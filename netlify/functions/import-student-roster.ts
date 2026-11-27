import type { Handler } from '@netlify/functions';
import { FieldValue } from 'firebase-admin/firestore';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type AuditLogEntry,
  type RosterImportPreview,
  type RosterImportResult,
  type RosterRejectionItem,
  type StudentRosterEntry,
  type StudentSummaryDoc,
} from '../../shared/types';
import {
  buildStudentSummaryDocId,
  chunkArray,
  isValidVitRegistrationNumber,
  isValidVitStudentEmail,
  normalizeEmail,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getFacultyById, getFacultyLookup, listFacultiesWithCounts } from './lib/faculties';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { getSemesterById } from './lib/semesters';
import {
  ensureSummaryDocsForRosterBatch,
  fetchDocsInChunks,
  invalidateDashboardCache,
  isStudentInSemesterRoster,
  syncVerificationToStudentSummaries,
} from './lib/summaries';

interface RosterEntryInput {
  registrationNumber?: string;
  studentName?: string;
  programme?: string;
  email?: string;
  facultyId?: string;
  facultyName?: string;
  department?: string; // School
  academicYear?: string;
}

interface RosterPostRequest {
  action?: 'import' | 'unlink' | 'remove' | 'update_faculty';
  semesterId?: string;
  registrationNumber?: string;
  registrationNumbers?: string[];
  removeAttendance?: boolean;
  facultyId?: string;
  entries?: RosterEntryInput[];
  dryRun?: boolean;
  allowOverwriteLinked?: boolean;
}

const MAX_ROSTER_IMPORT = 15_000;
const BATCH_LIMIT = 400;

function belongsToFallRoster(entry: StudentRosterEntry): boolean {
  if (!entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID) {
    return true;
  }
  if (entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) {
    return true;
  }
  if (Array.isArray(entry.semesterIds) && entry.semesterIds.includes(DEFAULT_SEMESTER_ID)) {
    return true;
  }
  return false;
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET', 'POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === 'GET' ? 'view_students' : 'import_roster',
    });
    const db = getAdminDb();

    // Cursor-paginated Roster listing scoped to semesterId + facultyId
    if (event.httpMethod === 'GET') {
      const policy = await getAttendancePolicy();
      const semesterId =
        (event.queryStringParameters?.semesterId ?? '').trim().toLowerCase() ||
        policy.activeSemesterId ||
        DEFAULT_SEMESTER_ID;
      const search = (event.queryStringParameters?.search ?? '').trim();
      const facultyId = (event.queryStringParameters?.facultyId ?? '').trim().toLowerCase();
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
      const isEmailSearch = search.includes('@');

      const [historySnap, faculties] = await Promise.all([
        db
          .collection('auditLogs')
          .where('action', '==', 'ROSTER_IMPORTED')
          .orderBy('timestamp', 'desc')
          .limit(30)
          .get(),
        listFacultiesWithCounts(semesterId),
      ]);

      const importHistory: AuditLogEntry[] = historySnap.docs
        .map((doc) => ({
          ...(doc.data() as AuditLogEntry),
          logId: doc.id,
        }))
        .filter((log) =>
          log.semesterId
            ? log.semesterId.trim().toLowerCase() === semesterId
            : semesterId === DEFAULT_SEMESTER_ID
        )
        .slice(0, 15);

      // Fall Semester (default): query `studentRoster` directly so 100% of existing Fall data is preserved
      if (semesterId === DEFAULT_SEMESTER_ID) {
        let rosterQuery: FirebaseFirestore.Query = db.collection('studentRoster');
        if (facultyId && facultyId !== 'all') {
          rosterQuery = rosterQuery.where('facultyId', '==', facultyId);
        }

        if (search) {
          if (isEmailSearch) {
            const lower = search.toLowerCase();
            rosterQuery = rosterQuery
              .where('email', '>=', lower)
              .where('email', '<=', `${lower}\uf8ff`)
              .orderBy('email', 'asc');
          } else {
            const upper = normalizeRegistrationNumber(search);
            rosterQuery = rosterQuery
              .where('registrationNumber', '>=', upper)
              .where('registrationNumber', '<=', `${upper}\uf8ff`)
              .orderBy('registrationNumber', 'asc');
          }
        } else {
          rosterQuery = rosterQuery.orderBy('registrationNumber', 'asc');
        }

        const countSnap = await rosterQuery.count().get();
        let totalCount = countSnap.data().count;

        if ((!facultyId || facultyId === 'all') && !search) {
          try {
            const otherSemSnap = await db
              .collection('studentRoster')
              .where('semesterId', '!=', DEFAULT_SEMESTER_ID)
              .count()
              .get();
            totalCount = Math.max(0, totalCount - otherSemSnap.data().count);
          } catch {
            // Non-fatal fallback
          }
        }

        if (cursorValues && cursorValues.length === 1) {
          rosterQuery = rosterQuery.startAfter(cursorValues[0]);
        }

        const rosterSnap = await rosterQuery.limit(pageSize + 1).get();
        const hasMore = rosterSnap.docs.length > pageSize;
        const pageDocs = hasMore ? rosterSnap.docs.slice(0, pageSize) : rosterSnap.docs;

        const roster: StudentRosterEntry[] = pageDocs
          .map((doc) => {
            const data = doc.data() as StudentRosterEntry;
            const fallFac = data.semesterFaculties?.[DEFAULT_SEMESTER_ID];
            return {
              ...data,
              registrationNumber: doc.id,
              facultyId: fallFac?.facultyId ?? data.facultyId ?? '',
              facultyName: fallFac?.facultyName ?? data.facultyName ?? '',
            };
          })
          .filter((entry) => belongsToFallRoster(entry));

        const lastDoc = pageDocs[pageDocs.length - 1];
        const lastRaw = lastDoc ? (lastDoc.data() as StudentRosterEntry) : null;
        const nextCursor =
          hasMore && lastDoc
            ? encodeCursor([isEmailSearch ? (lastRaw?.email ?? '') : lastDoc.id])
            : null;

        return jsonResponse(200, {
          roster,
          faculties,
          semesterId,
          totalCount,
          pageSize,
          nextCursor,
          hasMore,
          importHistory,
        });
      }

      // Non-Fall Semesters: read strictly EXC students officially registered in this semester's roster
      // (never mixes Fall students or stray attendance-only summary docs!)
      const [byArraySnap, byDirectSnap] = await Promise.all([
        db.collection('studentRoster').where('semesterIds', 'array-contains', semesterId).get(),
        db.collection('studentRoster').where('semesterId', '==', semesterId).get(),
      ]);

      const mergedByReg = new Map<string, StudentRosterEntry>();
      for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
        const data = doc.data() as StudentRosterEntry;
        if (!isStudentInSemesterRoster(data, semesterId)) continue;
        const semFac = data.semesterFaculties?.[semesterId];
        mergedByReg.set(doc.id, {
          ...data,
          registrationNumber: doc.id,
          semesterId,
          facultyId: semFac?.facultyId ?? (data.semesterId === semesterId ? data.facultyId : '') ?? '',
          facultyName:
            semFac?.facultyName ?? (data.semesterId === semesterId ? data.facultyName : '') ?? '',
        });
      }

      let filtered = Array.from(mergedByReg.values());
      if (facultyId && facultyId !== 'all') {
        filtered = filtered.filter((s) => s.facultyId === facultyId);
      }
      if (search) {
        if (isEmailSearch) {
          const lower = search.toLowerCase();
          filtered = filtered.filter((s) => (s.email || '').toLowerCase().startsWith(lower));
        } else {
          const upper = normalizeRegistrationNumber(search);
          filtered = filtered.filter((s) => s.registrationNumber.startsWith(upper));
        }
      }

      filtered.sort((a, b) =>
        isEmailSearch
          ? (a.email || '').localeCompare(b.email || '')
          : a.registrationNumber.localeCompare(b.registrationNumber)
      );

      const offset =
        cursorValues && typeof cursorValues[0] === 'number' && cursorValues[0] >= 0
          ? cursorValues[0]
          : 0;
      const totalCount = filtered.length;
      const roster = filtered.slice(offset, offset + pageSize);
      const hasMore = offset + pageSize < totalCount;
      const nextCursor = hasMore ? encodeCursor([offset + pageSize]) : null;

      return jsonResponse(200, {
        roster,
        faculties,
        semesterId,
        totalCount,
        pageSize,
        nextCursor,
        hasMore,
        importHistory,
      });
    }

    const body = parseJsonBody<RosterPostRequest>(event);

    // -------------------------------------------------------------------------
    // Action 1: Admin-controlled identity unlink workflow
    // -------------------------------------------------------------------------
    if (body.action === 'unlink') {
      const regNo = normalizeRegistrationNumber(body.registrationNumber ?? '');
      if (!regNo) {
        throw new HttpError(400, 'Registration number is required to unlink.', 'MISSING_REG_NO');
      }

      const rosterRef = db.collection('studentRoster').doc(regNo);
      const rosterSnap = await rosterRef.get();
      if (!rosterSnap.exists) {
        throw new HttpError(404, 'Roster entry not found.', 'NOT_FOUND');
      }

      const rosterData = rosterSnap.data() as StudentRosterEntry;
      const linkedUid = rosterData.linkedUid;
      const now = new Date().toISOString();

      await db.runTransaction(async (tx) => {
        tx.set(rosterRef, { linkedUid: null, updatedAt: now }, { merge: true });
        if (linkedUid) {
          const userRef = db.collection('users').doc(linkedUid);
          tx.set(
            userRef,
            {
              registrationNumber: null,
              isVerified: false,
              updatedAt: now,
            },
            { merge: true }
          );
        }
      });

      await Promise.all([
        syncVerificationToStudentSummaries({
          registrationNumber: regNo,
          isVerified: false,
          linkedUid: null,
        }),
        invalidateDashboardCache(),
        recordAuditLog({
          action: 'STUDENT_UNLINKED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          description: `Unlinked Google account (${linkedUid ?? 'none'}) from registration number ${regNo}.`,
          affectedRecords: 1,
        }),
      ]);

      return jsonResponse(200, {
        unlinked: true,
        registrationNumber: regNo,
        message: `Unlinked account from ${regNo}. The student will be prompted to re-verify on next login.`,
      });
    }

    // -------------------------------------------------------------------------
    // Action 2: Reassign a student to another NSS Faculty (semester-scoped)
    // -------------------------------------------------------------------------
    if (body.action === 'update_faculty') {
      const regNo = normalizeRegistrationNumber(body.registrationNumber ?? '');
      if (!regNo) {
        throw new HttpError(400, 'Registration number is required.', 'MISSING_REG_NO');
      }

      const policy = await getAttendancePolicy();
      const facultyId = (body.facultyId ?? '').trim().toLowerCase();
      let facultyName = '';
      let targetSemesterId =
        (body.semesterId ?? '').trim().toLowerCase() ||
        policy.activeSemesterId ||
        DEFAULT_SEMESTER_ID;

      if (facultyId) {
        const fac = await getFacultyById(facultyId);
        if (!fac) {
          throw new HttpError(404, 'Selected NSS faculty was not found.', 'FACULTY_NOT_FOUND');
        }
        facultyName = fac.facultyName;
        if (!body.semesterId && fac.semesterId) {
          targetSemesterId = fac.semesterId;
        }
      }

      const rosterRef = db.collection('studentRoster').doc(regNo);
      const rosterSnap = await rosterRef.get();
      if (!rosterSnap.exists) {
        throw new HttpError(404, 'Student not found in roster.', 'NOT_FOUND');
      }

      const existing = rosterSnap.data() as StudentRosterEntry;
      const now = new Date().toISOString();

      const nextSemesterFaculties: Record<string, { facultyId: string; facultyName: string }> = {
        ...(existing.semesterFaculties ?? {}),
      };
      if (
        existing.facultyId &&
        (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID) &&
        !nextSemesterFaculties[DEFAULT_SEMESTER_ID]
      ) {
        nextSemesterFaculties[DEFAULT_SEMESTER_ID] = {
          facultyId: existing.facultyId,
          facultyName: existing.facultyName || '',
        };
      }
      nextSemesterFaculties[targetSemesterId] = {
        facultyId: facultyId || '',
        facultyName,
      };

      const updateTopLevel =
        targetSemesterId === DEFAULT_SEMESTER_ID ||
        !existing.facultyId ||
        existing.semesterId === targetSemesterId;

      await rosterRef.set(
        {
          ...(updateTopLevel ? { facultyId: facultyId || '', facultyName } : {}),
          semesterFaculties: nextSemesterFaculties,
          updatedAt: now,
        },
        { merge: true }
      );

      if (existing.linkedUid && targetSemesterId === policy.activeSemesterId) {
        await db
          .collection('users')
          .doc(existing.linkedUid)
          .set(
            {
              facultyId: facultyId || null,
              facultyName,
              updatedAt: now,
            },
            { merge: true }
          );
      }

      const summaryDocRef = db
        .collection('studentSummaries')
        .doc(buildStudentSummaryDocId(targetSemesterId, regNo));
      const summarySnap = await summaryDocRef.get();
      if (summarySnap.exists) {
        await summaryDocRef.update({
          facultyId: facultyId || '',
          facultyName,
          lastUpdated: now,
        });
      }

      await recordAuditLog({
        action: 'FACULTY_UPDATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        semesterId: targetSemesterId,
        description: `Assigned student ${regNo} to NSS Faculty: ${facultyName || 'Unassigned'} (${targetSemesterId}).`,
        affectedRecords: 1,
      });

      return jsonResponse(200, {
        updated: true,
        registrationNumber: regNo,
        facultyId,
        facultyName,
        message: `Updated faculty assignment for ${regNo} to ${facultyName || 'Unassigned'}.`,
      });
    }

    // -------------------------------------------------------------------------
    // Action 3: Remove one or multiple students from the semester roster
    // -------------------------------------------------------------------------
    if (body.action === 'remove') {
      const rawList = [
        ...(body.registrationNumber ? [body.registrationNumber] : []),
        ...(Array.isArray(body.registrationNumbers) ? body.registrationNumbers : []),
      ];
      const regNos = Array.from(
        new Set(rawList.map((r) => normalizeRegistrationNumber(String(r ?? ''))).filter(Boolean))
      );

      if (regNos.length === 0) {
        throw new HttpError(
          400,
          'At least one registration number is required to remove.',
          'MISSING_REG_NO'
        );
      }
      if (regNos.length > 500) {
        throw new HttpError(
          400,
          'You can remove up to 500 students in a single operation.',
          'TOO_MANY_REMOVALS'
        );
      }

      const policy = await getAttendancePolicy();
      const targetSemesterId =
        (body.semesterId ?? '').trim().toLowerCase() ||
        policy.activeSemesterId ||
        DEFAULT_SEMESTER_ID;

      const removeAttendance = body.removeAttendance === true;
      const existingMap = await fetchDocsInChunks<StudentRosterEntry>('studentRoster', regNos);
      const foundRegNos = regNos.filter((r) => existingMap.has(r));

      if (foundRegNos.length === 0) {
        throw new HttpError(404, 'No matching students were found in the roster.', 'NOT_FOUND');
      }

      const now = new Date().toISOString();

      // Determine which students are enrolled in OTHER semesters so we NEVER delete their other-semester records
      const otherSemesterMap = new Map<string, Set<string>>();
      foundRegNos.forEach((regNo) => {
        const entry = existingMap.get(regNo);
        const others = new Set<string>();
        if (entry?.semesterFaculties) {
          Object.keys(entry.semesterFaculties).forEach((s) => {
            if (s !== targetSemesterId) others.add(s);
          });
        }
        if (Array.isArray(entry?.semesterIds)) {
          entry.semesterIds.forEach((s) => {
            if (s !== targetSemesterId) others.add(s);
          });
        }
        if (
          targetSemesterId !== DEFAULT_SEMESTER_ID &&
          entry &&
          (!entry.semesterId || entry.semesterId === DEFAULT_SEMESTER_ID)
        ) {
          others.add(DEFAULT_SEMESTER_ID);
        }
        otherSemesterMap.set(regNo, others);
      });

      // 1. Delete `studentSummaries` ONLY for targetSemesterId (and inspect other summaries)
      let removedSummaries = 0;
      for (const regNoChunk of chunkArray(foundRegNos, 30)) {
        const sumSnap = await db
          .collection('studentSummaries')
          .where('registrationNumber', 'in', regNoChunk)
          .get();

        const targetDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
        sumSnap.docs.forEach((doc) => {
          const s = doc.data() as StudentSummaryDoc;
          if (s.semesterId === targetSemesterId) {
            targetDocs.push(doc);
          } else if (s.semesterId) {
            otherSemesterMap.get(s.registrationNumber)?.add(s.semesterId);
          }
        });

        for (const docChunk of chunkArray(targetDocs, BATCH_LIMIT)) {
          const batch = db.batch();
          docChunk.forEach((doc) => {
            batch.delete(doc.ref);
            removedSummaries += 1;
          });
          await batch.commit();
        }
      }

      // 2. Delete studentRoster doc only if student has NO other semesters; otherwise preserve other semesters
      const linkedUidsUnlinked: string[] = [];
      for (const chunk of chunkArray(foundRegNos, Math.floor(BATCH_LIMIT / 2))) {
        const batch = db.batch();
        for (const regNo of chunk) {
          const entry = existingMap.get(regNo);
          const otherSems = Array.from(otherSemesterMap.get(regNo) ?? []);
          const rosterRef = db.collection('studentRoster').doc(regNo);

          if (otherSems.length === 0) {
            batch.delete(rosterRef);
            if (entry?.linkedUid) {
              linkedUidsUnlinked.push(entry.linkedUid);
              batch.set(
                db.collection('users').doc(entry.linkedUid),
                {
                  registrationNumber: null,
                  facultyId: null,
                  facultyName: '',
                  isVerified: false,
                  updatedAt: now,
                },
                { merge: true }
              );
            }
          } else {
            const fallbackSem = otherSems.includes(DEFAULT_SEMESTER_ID)
              ? DEFAULT_SEMESTER_ID
              : otherSems[0];
            const fallbackFac = entry?.semesterFaculties?.[fallbackSem];
            const nextFacMap = { ...(entry?.semesterFaculties ?? {}) };
            delete nextFacMap[targetSemesterId];

            batch.set(
              rosterRef,
              {
                semesterId: fallbackSem,
                semesterIds: otherSems,
                semesterFaculties: nextFacMap,
                ...(targetSemesterId === DEFAULT_SEMESTER_ID && fallbackFac
                  ? { facultyId: fallbackFac.facultyId, facultyName: fallbackFac.facultyName }
                  : {}),
                updatedAt: now,
              },
              { merge: true }
            );
          }
        }
        await batch.commit();
      }

      // 3. Optionally delete attendance entries ONLY for targetSemesterId and decrement event counters
      let removedAttendanceCount = 0;
      if (removeAttendance) {
        const eventAdjustments = new Map<string, { count: number; hours: number }>();

        for (const regNoChunk of chunkArray(foundRegNos, 30)) {
          const attSnap = await db
            .collection('attendance')
            .where('registrationNumber', 'in', regNoChunk)
            .get();

          const semAttDocs = attSnap.docs.filter((doc) => {
            const rec = doc.data() as AttendanceRecord;
            return !rec.semesterId || rec.semesterId === targetSemesterId;
          });

          for (const docChunk of chunkArray(semAttDocs, BATCH_LIMIT)) {
            const batch = db.batch();
            docChunk.forEach((doc) => {
              const rec = doc.data() as AttendanceRecord;
              const prev = eventAdjustments.get(rec.eventId) ?? { count: 0, hours: 0 };
              prev.count += 1;
              prev.hours += Number(rec.creditHoursSnapshot) || 0;
              eventAdjustments.set(rec.eventId, prev);
              batch.delete(doc.ref);
              removedAttendanceCount += 1;
            });
            await batch.commit();
          }
        }

        if (eventAdjustments.size > 0) {
          for (const entriesChunk of chunkArray(
            Array.from(eventAdjustments.entries()),
            BATCH_LIMIT
          )) {
            const batch = db.batch();
            for (const [eventId, delta] of entriesChunk) {
              batch.set(
                db.collection('events').doc(eventId),
                {
                  attendanceCount: FieldValue.increment(-delta.count),
                  totalHoursDistributed: FieldValue.increment(-Math.round(delta.hours * 100) / 100),
                  updatedAt: now,
                },
                { merge: true }
              );
            }
            await batch.commit();
          }
        }
      }

      await Promise.all([
        invalidateDashboardCache(targetSemesterId),
        recordAuditLog({
          action: 'STUDENT_REMOVED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          semesterId: targetSemesterId,
          description: `Removed ${foundRegNos.length} ${
            foundRegNos.length === 1 ? `student (${foundRegNos[0]})` : 'students'
          } from ${targetSemesterId} roster${
            removeAttendance ? ` along with ${removedAttendanceCount} attendance entries` : ''
          }.`,
          affectedRecords: foundRegNos.length,
        }),
      ]);

      return jsonResponse(200, {
        removed: true,
        removedCount: foundRegNos.length,
        removedSummaries,
        removedAttendanceCount,
        unlinkedAccounts: linkedUidsUnlinked.length,
        registrationNumbers: foundRegNos,
        message:
          foundRegNos.length === 1
            ? `Removed student ${foundRegNos[0]} from the roster.`
            : `Removed ${foundRegNos.length} students from the roster.`,
      });
    }

    // -------------------------------------------------------------------------
    // Action 4: Bulk Excel / Single Student Add & Roster Import (semester-scoped)
    // -------------------------------------------------------------------------
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    const dryRun = body.dryRun === true;
    const allowOverwriteLinked = body.allowOverwriteLinked === true;
    const defaultFacultyIdParam = (body.facultyId ?? '').trim().toLowerCase();

    if (rawEntries.length === 0) {
      throw new HttpError(400, 'No student roster entries were provided.', 'EMPTY_ROSTER');
    }

    if (rawEntries.length > MAX_ROSTER_IMPORT) {
      throw new HttpError(
        400,
        `Cannot import more than ${MAX_ROSTER_IMPORT.toLocaleString()} roster rows at once.`,
        'TOO_MANY_ROWS'
      );
    }

    const policy = await getAttendancePolicy();
    const targetSemesterId =
      (body.semesterId ?? '').trim().toLowerCase() ||
      policy.activeSemesterId ||
      DEFAULT_SEMESTER_ID;
    const targetSemester = await getSemesterById(targetSemesterId);

    const facultyLookup = await getFacultyLookup(targetSemesterId);
    const defaultFaculty = defaultFacultyIdParam
      ? facultyLookup.byId.get(defaultFacultyIdParam) ?? null
      : null;

    if (defaultFacultyIdParam && !defaultFaculty) {
      throw new HttpError(
        400,
        'Selected NSS faculty was not found in this semester.',
        'FACULTY_NOT_FOUND'
      );
    }

    // Pre-validate formats & deduplicate inside upload first
    const seenRegNos = new Set<string>();
    const seenEmails = new Set<string>();
    const rejected: RosterRejectionItem[] = [];
    const candidates: Array<{
      rowNumber: number;
      registrationNumber: string;
      studentName: string;
      programme: string;
      email: string;
      facultyId: string;
      facultyName: string;
      department: string;
      academicYear: string;
    }> = [];

    rawEntries.forEach((row, idx) => {
      const rowNumber = idx + 1;
      const regNo = normalizeRegistrationNumber(String(row.registrationNumber ?? ''));
      const studentName = String(row.studentName ?? '').trim();
      const programme = String(row.programme ?? '').trim();
      const email = normalizeEmail(String(row.email ?? ''));
      const department = String(row.department ?? '').trim();
      const academicYear = String(row.academicYear ?? '').trim();

      const rowFacIdRaw = String(row.facultyId ?? '').trim().toLowerCase();
      const rowFacNameRaw = String(row.facultyName ?? '').trim();
      const matchedFac =
        (rowFacIdRaw ? facultyLookup.byId.get(rowFacIdRaw) : undefined) ??
        (rowFacNameRaw ? facultyLookup.byNameLower.get(rowFacNameRaw.toLowerCase()) : undefined) ??
        defaultFaculty;

      const resolvedFacultyId = matchedFac?.facultyId ?? '';
      const resolvedFacultyName = matchedFac?.facultyName ?? rowFacNameRaw;

      if (!isValidVitRegistrationNumber(regNo)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo || '(empty)',
          email,
          reason: 'INVALID_REG_NO',
          message: 'Invalid VIT registration number format (expected e.g. 23MID0283).',
        });
        return;
      }

      if (email && !isValidVitStudentEmail(email)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: 'INVALID_EMAIL_DOMAIN',
          message: 'If provided, email must be a valid @vitstudent.ac.in or @vit.ac.in address.',
        });
        return;
      }

      if (seenRegNos.has(regNo)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: 'DUPLICATE_REG_NO',
          message: 'Duplicate registration number in this upload.',
        });
        return;
      }

      if (email && seenEmails.has(email)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email,
          reason: 'DUPLICATE_EMAIL',
          message: 'Duplicate VIT email address in this upload.',
        });
        return;
      }

      seenRegNos.add(regNo);
      if (email) seenEmails.add(email);
      candidates.push({
        rowNumber,
        registrationNumber: regNo,
        studentName,
        programme,
        email,
        facultyId: resolvedFacultyId,
        facultyName: resolvedFacultyName,
        department,
        academicYear,
      });
    });

    const existingByRegNo = await fetchDocsInChunks<StudentRosterEntry>(
      'studentRoster',
      candidates.map((c) => c.registrationNumber)
    );

    const existingRegByEmail = new Map<string, string>();
    if (candidates.some((c) => Boolean(c.email))) {
      const existingEmailSnap = await db.collection('studentRoster').select('email').get();
      existingEmailSnap.docs.forEach((doc) => {
        const email = doc.get('email') as string | undefined;
        if (email) {
          existingRegByEmail.set(normalizeEmail(email), doc.id);
        }
      });
    }

    const validEntries: Array<{
      registrationNumber: string;
      studentName: string;
      programme: string;
      email: string;
      facultyId: string;
      facultyName: string;
      department: string;
      academicYear: string;
      action: 'create' | 'update';
    }> = [];

    let newCount = 0;
    let updateCount = 0;
    let protectedLinkedCount = 0;

    for (const item of candidates) {
      if (item.email) {
        const existingOwnerOfEmail = existingRegByEmail.get(item.email);
        if (existingOwnerOfEmail && existingOwnerOfEmail !== item.registrationNumber) {
          rejected.push({
            rowNumber: item.rowNumber,
            registrationNumber: item.registrationNumber,
            email: item.email,
            reason: 'DUPLICATE_EMAIL',
            message: `Email is already mapped to another registration number (${existingOwnerOfEmail}).`,
          });
          continue;
        }
      }

      const existingEntry = existingByRegNo.get(item.registrationNumber);
      if (existingEntry) {
        const effectiveEmail = item.email || normalizeEmail(existingEntry.email || '');
        const isEmailChanging =
          Boolean(item.email) &&
          Boolean(existingEntry.email) &&
          normalizeEmail(existingEntry.email) !== item.email;

        if (existingEntry.linkedUid && isEmailChanging && !allowOverwriteLinked) {
          protectedLinkedCount += 1;
          rejected.push({
            rowNumber: item.rowNumber,
            registrationNumber: item.registrationNumber,
            email: item.email,
            reason: 'ALREADY_LINKED_PROTECTED',
            message:
              'Already linked to a verified student Google account. Enable explicit overwrite approval to modify email.',
          });
          continue;
        }
        updateCount += 1;
        const existingSemFac = existingEntry.semesterFaculties?.[targetSemesterId];
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existingEntry.studentName || '',
          programme: item.programme || existingEntry.programme || '',
          email: effectiveEmail,
          facultyId:
            item.facultyId ||
            existingSemFac?.facultyId ||
            (targetSemesterId === DEFAULT_SEMESTER_ID ? existingEntry.facultyId : '') ||
            '',
          facultyName:
            item.facultyName ||
            existingSemFac?.facultyName ||
            (targetSemesterId === DEFAULT_SEMESTER_ID ? existingEntry.facultyName : '') ||
            '',
          department: item.department || existingEntry.department || '',
          academicYear: item.academicYear || existingEntry.academicYear || '',
          action: 'update',
        });
      } else {
        newCount += 1;
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName,
          programme: item.programme,
          email: item.email,
          facultyId: item.facultyId,
          facultyName: item.facultyName,
          department: item.department,
          academicYear: item.academicYear,
          action: 'create',
        });
      }
    }

    const preview: RosterImportPreview = {
      totalSubmitted: rawEntries.length,
      validCount: validEntries.length,
      newCount,
      updateCount,
      protectedLinkedCount,
      rejectedCount: rejected.length,
      rejected: rejected.slice(0, 500),
      validEntries: validEntries.map((v) => ({
        registrationNumber: v.registrationNumber,
        email: v.email,
        action: v.action,
      })),
    };

    if (dryRun) {
      return jsonResponse(200, preview);
    }

    const now = new Date().toISOString();
    let importedCount = 0;
    const summarySyncList: Array<{
      registrationNumber: string;
      studentName?: string;
      programme?: string;
      email: string;
      facultyId?: string;
      facultyName?: string;
      department?: string;
      academicYear?: string;
      isVerified: boolean;
      linkedUid: string | null;
    }> = [];

    for (const chunk of chunkArray(validEntries, Math.floor(BATCH_LIMIT / 2))) {
      const batch = db.batch();

      for (const item of chunk) {
        const existing = existingByRegNo.get(item.registrationNumber);
        const rosterRef = db.collection('studentRoster').doc(item.registrationNumber);

        const emailChangedOnLinked =
          Boolean(existing?.linkedUid) &&
          Boolean(item.email) &&
          Boolean(existing?.email) &&
          normalizeEmail(existing?.email ?? '') !== item.email;

        const nextLinkedUid = emailChangedOnLinked ? null : (existing?.linkedUid ?? null);

        // Preserve existing semester assignments without ever overwriting Fall Semester data
        const nextSemesterFaculties: Record<string, { facultyId: string; facultyName: string }> = {
          ...(existing?.semesterFaculties ?? {}),
        };
        if (
          existing &&
          existing.facultyId &&
          (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID) &&
          !nextSemesterFaculties[DEFAULT_SEMESTER_ID]
        ) {
          nextSemesterFaculties[DEFAULT_SEMESTER_ID] = {
            facultyId: existing.facultyId,
            facultyName: existing.facultyName || '',
          };
        }
        if (item.facultyId || item.facultyName) {
          nextSemesterFaculties[targetSemesterId] = {
            facultyId: item.facultyId,
            facultyName: item.facultyName,
          };
        }

        const semIdSet = new Set<string>(existing?.semesterIds ?? []);
        if (existing) {
          semIdSet.add(existing.semesterId || DEFAULT_SEMESTER_ID);
        }
        semIdSet.add(targetSemesterId);

        const isFallOrBrandNew = targetSemesterId === DEFAULT_SEMESTER_ID || !existing;
        const topFacultyId = isFallOrBrandNew
          ? item.facultyId || existing?.facultyId || ''
          : existing?.facultyId || item.facultyId || '';
        const topFacultyName = isFallOrBrandNew
          ? item.facultyName || existing?.facultyName || ''
          : existing?.facultyName || item.facultyName || '';
        const topSemesterId =
          targetSemesterId === DEFAULT_SEMESTER_ID ||
          (existing && (!existing.semesterId || existing.semesterId === DEFAULT_SEMESTER_ID))
            ? DEFAULT_SEMESTER_ID
            : targetSemesterId;

        const docData: StudentRosterEntry = {
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existing?.studentName || '',
          programme: item.programme || existing?.programme || '',
          email: item.email || existing?.email || '',
          facultyId: topFacultyId,
          facultyName: topFacultyName,
          department: item.department || existing?.department || '',
          academicYear: item.academicYear || existing?.academicYear || '',
          semesterId: topSemesterId,
          semesterIds: Array.from(semIdSet),
          semesterFaculties: nextSemesterFaculties,
          isActive: true,
          linkedUid: nextLinkedUid,
          importedAt: existing?.importedAt ?? now,
          importedBy: authCtx.uid,
          updatedAt: now,
        };

        batch.set(rosterRef, docData, { merge: true });

        if (emailChangedOnLinked && existing?.linkedUid) {
          batch.set(
            db.collection('users').doc(existing.linkedUid),
            {
              registrationNumber: null,
              facultyId: null,
              facultyName: '',
              isVerified: false,
              updatedAt: now,
            },
            { merge: true }
          );
        } else if (nextLinkedUid) {
          batch.set(
            db.collection('users').doc(nextLinkedUid),
            {
              ...(targetSemesterId === policy.activeSemesterId && item.facultyId
                ? { facultyId: item.facultyId }
                : {}),
              ...(targetSemesterId === policy.activeSemesterId && item.facultyName
                ? { facultyName: item.facultyName }
                : {}),
              ...(docData.studentName ? { displayName: docData.studentName } : {}),
              ...(docData.programme ? { programme: docData.programme } : {}),
              ...(docData.department ? { department: docData.department } : {}),
              updatedAt: now,
            },
            { merge: true }
          );
        }

        summarySyncList.push({
          registrationNumber: item.registrationNumber,
          studentName: docData.studentName,
          programme: docData.programme,
          email: docData.email,
          facultyId: item.facultyId,
          facultyName: item.facultyName,
          department: docData.department,
          academicYear: docData.academicYear,
          isVerified: Boolean(nextLinkedUid),
          linkedUid: nextLinkedUid,
        });

        importedCount += 1;
      }

      await batch.commit();
    }

    // Materialize baseline studentSummaries in the target semester for instant indexed pagination
    if (summarySyncList.length > 0) {
      await ensureSummaryDocsForRosterBatch({
        entries: summarySyncList,
        semesterId: targetSemesterId,
        semesterName: targetSemester?.semesterName ?? targetSemesterId,
        eligibleEventCount: targetSemester?.eligibleEventCount ?? 0,
      });
    }

    await invalidateDashboardCache(targetSemesterId);

    const facultyContextLabel = defaultFaculty ? ` for ${defaultFaculty.facultyName}` : '';
    const semesterLabel = targetSemester?.semesterName ?? targetSemesterId;
    await recordAuditLog({
      action: rawEntries.length === 1 && newCount === 1 ? 'STUDENT_ADDED' : 'ROSTER_IMPORTED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: targetSemesterId,
      description: `Imported student roster (${semesterLabel})${facultyContextLabel}: ${importedCount} applied (${newCount} new, ${updateCount} updated), ${rejected.length} rejected out of ${rawEntries.length} rows.`,
      affectedRecords: importedCount,
    });

    const result: RosterImportResult = {
      ...preview,
      importedCount,
      message: `Saved ${importedCount} ${importedCount === 1 ? 'student' : 'students'}${facultyContextLabel} in ${semesterLabel}.`,
    };

    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};

import type { Handler } from '@netlify/functions';
import { FieldValue } from 'firebase-admin/firestore';
import type {
  AttendanceRecord,
  AuditLogEntry,
  RosterImportPreview,
  RosterImportResult,
  RosterRejectionItem,
  StudentRosterEntry,
} from '../../shared/types';
import {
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

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET', 'POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === 'GET' ? 'view_students' : 'import_roster',
    });
    const db = getAdminDb();

    // Cursor-paginated Roster listing (pageSize 25–50) + `.count()` total + optional facultyId filter
    if (event.httpMethod === 'GET') {
      const search = (event.queryStringParameters?.search ?? '').trim();
      const facultyId = (event.queryStringParameters?.facultyId ?? '').trim().toLowerCase();
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

      let rosterQuery: FirebaseFirestore.Query = db.collection('studentRoster');
      if (facultyId && facultyId !== 'all') {
        rosterQuery = rosterQuery.where('facultyId', '==', facultyId);
      }

      const isEmailSearch = search.includes('@');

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

      const [countSnap, historySnap, faculties] = await Promise.all([
        rosterQuery.count().get(),
        db
          .collection('auditLogs')
          .where('action', '==', 'ROSTER_IMPORTED')
          .orderBy('timestamp', 'desc')
          .limit(15)
          .get(),
        listFacultiesWithCounts(),
      ]);

      if (cursorValues && cursorValues.length === 1) {
        rosterQuery = rosterQuery.startAfter(cursorValues[0]);
      }

      const rosterSnap = await rosterQuery.limit(pageSize + 1).get();
      const hasMore = rosterSnap.docs.length > pageSize;
      const pageDocs = hasMore ? rosterSnap.docs.slice(0, pageSize) : rosterSnap.docs;

      const roster: StudentRosterEntry[] = pageDocs.map((doc) => ({
        ...(doc.data() as StudentRosterEntry),
        registrationNumber: doc.id,
      }));

      const lastItem = roster[roster.length - 1];
      const nextCursor =
        hasMore && lastItem
          ? encodeCursor([isEmailSearch ? lastItem.email : lastItem.registrationNumber])
          : null;

      const importHistory: AuditLogEntry[] = historySnap.docs.map((doc) => ({
        ...(doc.data() as AuditLogEntry),
        logId: doc.id,
      }));

      return jsonResponse(200, {
        roster,
        faculties,
        totalCount: countSnap.data().count,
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
    // Action 2: Reassign a student to another NSS Faculty
    // -------------------------------------------------------------------------
    if (body.action === 'update_faculty') {
      const regNo = normalizeRegistrationNumber(body.registrationNumber ?? '');
      if (!regNo) {
        throw new HttpError(400, 'Registration number is required.', 'MISSING_REG_NO');
      }

      const facultyId = (body.facultyId ?? '').trim().toLowerCase();
      let facultyName = '';
      if (facultyId) {
        const fac = await getFacultyById(facultyId);
        if (!fac) {
          throw new HttpError(404, 'Selected NSS faculty was not found.', 'FACULTY_NOT_FOUND');
        }
        facultyName = fac.facultyName;
      }

      const rosterRef = db.collection('studentRoster').doc(regNo);
      const rosterSnap = await rosterRef.get();
      if (!rosterSnap.exists) {
        throw new HttpError(404, 'Student not found in roster.', 'NOT_FOUND');
      }

      const existing = rosterSnap.data() as StudentRosterEntry;
      const now = new Date().toISOString();

      await rosterRef.set(
        {
          facultyId: facultyId || '',
          facultyName,
          updatedAt: now,
        },
        { merge: true }
      );

      if (existing.linkedUid) {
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

      const summariesSnap = await db
        .collection('studentSummaries')
        .where('registrationNumber', '==', regNo)
        .get();
      for (const chunk of chunkArray(summariesSnap.docs, BATCH_LIMIT)) {
        const batch = db.batch();
        chunk.forEach((doc) => {
          batch.update(doc.ref, {
            facultyId: facultyId || '',
            facultyName,
            lastUpdated: now,
          });
        });
        await batch.commit();
      }

      await recordAuditLog({
        action: 'FACULTY_UPDATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Assigned student ${regNo} to NSS Faculty: ${facultyName || 'Unassigned'}.`,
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
    // Action 3: Remove one or multiple students from the NSS roster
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

      const removeAttendance = body.removeAttendance === true;
      const existingMap = await fetchDocsInChunks<StudentRosterEntry>('studentRoster', regNos);
      const foundRegNos = regNos.filter((r) => existingMap.has(r));

      if (foundRegNos.length === 0) {
        throw new HttpError(404, 'No matching students were found in the roster.', 'NOT_FOUND');
      }

      const now = new Date().toISOString();
      const linkedUids: string[] = [];
      foundRegNos.forEach((regNo) => {
        const entry = existingMap.get(regNo);
        if (entry?.linkedUid) linkedUids.push(entry.linkedUid);
      });

      // 1. Delete studentRoster documents & unlink associated user accounts
      for (const chunk of chunkArray(foundRegNos, Math.floor(BATCH_LIMIT / 2))) {
        const batch = db.batch();
        for (const regNo of chunk) {
          batch.delete(db.collection('studentRoster').doc(regNo));
          const linkedUid = existingMap.get(regNo)?.linkedUid;
          if (linkedUid) {
            batch.set(
              db.collection('users').doc(linkedUid),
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
        }
        await batch.commit();
      }

      // 2. Delete all materialized studentSummaries for removed students
      let removedSummaries = 0;
      for (const regNoChunk of chunkArray(foundRegNos, 30)) {
        const sumSnap = await db
          .collection('studentSummaries')
          .where('registrationNumber', 'in', regNoChunk)
          .get();
        for (const docChunk of chunkArray(sumSnap.docs, BATCH_LIMIT)) {
          const batch = db.batch();
          docChunk.forEach((doc) => {
            batch.delete(doc.ref);
            removedSummaries += 1;
          });
          await batch.commit();
        }
      }

      // 3. Optionally delete historical attendance entries and decrement event counters
      let removedAttendanceCount = 0;
      if (removeAttendance) {
        const eventAdjustments = new Map<string, { count: number; hours: number }>();

        for (const regNoChunk of chunkArray(foundRegNos, 30)) {
          const attSnap = await db
            .collection('attendance')
            .where('registrationNumber', 'in', regNoChunk)
            .get();

          for (const docChunk of chunkArray(attSnap.docs, BATCH_LIMIT)) {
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
          for (const entriesChunk of chunkArray(Array.from(eventAdjustments.entries()), BATCH_LIMIT)) {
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

      const policy = await getAttendancePolicy();
      await Promise.all([
        invalidateDashboardCache(policy.activeSemesterId),
        recordAuditLog({
          action: 'STUDENT_REMOVED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          semesterId: policy.activeSemesterId,
          description: `Removed ${foundRegNos.length} ${
            foundRegNos.length === 1 ? `student (${foundRegNos[0]})` : 'students'
          } from roster${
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
        unlinkedAccounts: linkedUids.length,
        registrationNumbers: foundRegNos,
        message:
          foundRegNos.length === 1
            ? `Removed student ${foundRegNos[0]} from the NSS roster.`
            : `Removed ${foundRegNos.length} students from the NSS roster.`,
      });
    }

    // -------------------------------------------------------------------------
    // Action 4: Bulk CSV / Single Student Add & Roster Import (up to 15,000 rows)
    // Supports assigning the entire uploaded dataset to one of the 8 faculties
    // OR reading per-row `faculty_id` / `faculty_name` columns.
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

    const facultyLookup = await getFacultyLookup();
    const defaultFaculty = defaultFacultyIdParam
      ? facultyLookup.byId.get(defaultFacultyIdParam) ?? null
      : null;

    if (defaultFacultyIdParam && !defaultFaculty) {
      throw new HttpError(400, 'Selected NSS faculty was not found.', 'FACULTY_NOT_FOUND');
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

      // Resolve row-level faculty or fall back to selected dataset faculty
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

      // Email is OPTIONAL (Excel sheets may only have Programme, Register No, Name, School).
      // If provided, it must be a valid @vitstudent.ac.in or @vit.ac.in address.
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

    // Fetch ONLY the submitted candidate regNos in 300-doc chunks + existing email conflict check
    const existingByRegNo = await fetchDocsInChunks<StudentRosterEntry>(
      'studentRoster',
      candidates.map((c) => c.registrationNumber)
    );

    // Check email uniqueness across roster using lightweight field projection
    const existingEmailSnap = await db.collection('studentRoster').select('email').get();
    const existingRegByEmail = new Map<string, string>();
    existingEmailSnap.docs.forEach((doc) => {
      const email = doc.get('email') as string | undefined;
      if (email) {
        existingRegByEmail.set(normalizeEmail(email), doc.id);
      }
    });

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
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existingEntry.studentName || '',
          programme: item.programme || existingEntry.programme || '',
          email: effectiveEmail,
          facultyId: item.facultyId || existingEntry.facultyId || '',
          facultyName: item.facultyName || existingEntry.facultyName || '',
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

        const docData: StudentRosterEntry = {
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existing?.studentName || '',
          programme: item.programme || existing?.programme || '',
          email: item.email || existing?.email || '',
          facultyId: item.facultyId || existing?.facultyId || '',
          facultyName: item.facultyName || existing?.facultyName || '',
          department: item.department || existing?.department || '',
          academicYear: item.academicYear || existing?.academicYear || '',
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
              ...(docData.facultyId ? { facultyId: docData.facultyId } : {}),
              ...(docData.facultyName ? { facultyName: docData.facultyName } : {}),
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
          facultyId: docData.facultyId,
          facultyName: docData.facultyName,
          department: docData.department,
          academicYear: docData.academicYear,
          isVerified: Boolean(nextLinkedUid),
          linkedUid: nextLinkedUid,
        });

        importedCount += 1;
      }

      await batch.commit();
    }

    // Materialize baseline studentSummaries in active semester for instant indexed admin pagination
    const policy = await getAttendancePolicy();
    const activeSemester = await getSemesterById(policy.activeSemesterId);
    if (summarySyncList.length > 0) {
      await ensureSummaryDocsForRosterBatch({
        entries: summarySyncList,
        semesterId: policy.activeSemesterId,
        semesterName: activeSemester?.semesterName ?? policy.activeSemester,
        eligibleEventCount: activeSemester?.eligibleEventCount ?? 0,
      });
    }

    await invalidateDashboardCache(policy.activeSemesterId);

    const facultyContextLabel = defaultFaculty ? ` for ${defaultFaculty.facultyName}` : '';
    await recordAuditLog({
      action: rawEntries.length === 1 && newCount === 1 ? 'STUDENT_ADDED' : 'ROSTER_IMPORTED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: policy.activeSemesterId,
      description: `Imported student roster${facultyContextLabel}: ${importedCount} applied (${newCount} new, ${updateCount} updated), ${rejected.length} rejected out of ${rawEntries.length} rows.`,
      affectedRecords: importedCount,
    });

    const result: RosterImportResult = {
      ...preview,
      importedCount,
      message: `Saved ${importedCount} ${importedCount === 1 ? 'student' : 'students'}${facultyContextLabel}.`,
    };

    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};

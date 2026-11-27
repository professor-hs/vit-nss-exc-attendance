import type { Handler } from '@netlify/functions';
import type {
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
  email?: string;
  department?: string;
  academicYear?: string;
}

interface RosterPostRequest {
  action?: 'import' | 'unlink';
  registrationNumber?: string;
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

    // Cursor-paginated Roster listing (pageSize 25–50) + `.count()` total
    if (event.httpMethod === 'GET') {
      const search = (event.queryStringParameters?.search ?? '').trim();
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

      let rosterQuery: FirebaseFirestore.Query = db.collection('studentRoster');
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

      const [countSnap, historySnap] = await Promise.all([
        rosterQuery.count().get(),
        db
          .collection('auditLogs')
          .where('action', '==', 'ROSTER_IMPORTED')
          .orderBy('timestamp', 'desc')
          .limit(15)
          .get(),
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
        totalCount: countSnap.data().count,
        pageSize,
        nextCursor,
        hasMore,
        importHistory,
      });
    }

    const body = parseJsonBody<RosterPostRequest>(event);

    // Admin-controlled identity unlink workflow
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

    // Bulk CSV / Manual Roster Import workflow (scalable up to 15,000 entries)
    const rawEntries = Array.isArray(body.entries) ? body.entries : [];
    const dryRun = body.dryRun === true;
    const allowOverwriteLinked = body.allowOverwriteLinked === true;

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

    // Pre-validate formats & deduplicate inside upload first
    const seenRegNos = new Set<string>();
    const seenEmails = new Set<string>();
    const rejected: RosterRejectionItem[] = [];
    const candidates: Array<{
      rowNumber: number;
      registrationNumber: string;
      studentName: string;
      email: string;
      department: string;
      academicYear: string;
    }> = [];

    rawEntries.forEach((row, idx) => {
      const rowNumber = idx + 1;
      const regNo = normalizeRegistrationNumber(String(row.registrationNumber ?? ''));
      const studentName = String(row.studentName ?? '').trim();
      const email = normalizeEmail(String(row.email ?? ''));
      const department = String(row.department ?? '').trim();
      const academicYear = String(row.academicYear ?? '').trim();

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

      if (!isValidVitStudentEmail(email)) {
        rejected.push({
          rowNumber,
          registrationNumber: regNo,
          email: email || '(empty)',
          reason: 'INVALID_EMAIL_DOMAIN',
          message: 'Email must be a valid @vitstudent.ac.in address.',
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

      if (seenEmails.has(email)) {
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
      seenEmails.add(email);
      candidates.push({
        rowNumber,
        registrationNumber: regNo,
        studentName,
        email,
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
      email: string;
      department: string;
      academicYear: string;
      action: 'create' | 'update';
    }> = [];

    let newCount = 0;
    let updateCount = 0;
    let protectedLinkedCount = 0;

    for (const item of candidates) {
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

      const existingEntry = existingByRegNo.get(item.registrationNumber);
      if (existingEntry) {
        const isEmailChanging = normalizeEmail(existingEntry.email) !== item.email;
        if (existingEntry.linkedUid && isEmailChanging && !allowOverwriteLinked) {
          protectedLinkedCount += 1;
          rejected.push({
            rowNumber: item.rowNumber,
            registrationNumber: item.registrationNumber,
            email: item.email,
            reason: 'ALREADY_LINKED_PROTECTED',
            message:
              'Already linked to a verified student Google account. Enable explicit overwrite approval to modify.',
          });
          continue;
        }
        updateCount += 1;
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existingEntry.studentName || '',
          email: item.email,
          department: item.department || existingEntry.department || '',
          academicYear: item.academicYear || existingEntry.academicYear || '',
          action: 'update',
        });
      } else {
        newCount += 1;
        validEntries.push({
          registrationNumber: item.registrationNumber,
          studentName: item.studentName,
          email: item.email,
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
      email: string;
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
          normalizeEmail(existing?.email ?? '') !== item.email;

        const nextLinkedUid = emailChangedOnLinked ? null : (existing?.linkedUid ?? null);

        const docData: StudentRosterEntry = {
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || existing?.studentName || '',
          email: item.email,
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
              isVerified: false,
              updatedAt: now,
            },
            { merge: true }
          );
        }

        summarySyncList.push({
          registrationNumber: item.registrationNumber,
          studentName: docData.studentName,
          email: item.email,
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

    await recordAuditLog({
      action: 'ROSTER_IMPORTED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: policy.activeSemesterId,
      description: `Imported student roster: ${importedCount} applied (${newCount} new, ${updateCount} updated), ${rejected.length} rejected out of ${rawEntries.length} rows.`,
      affectedRecords: importedCount,
    });

    const result: RosterImportResult = {
      ...preview,
      importedCount,
      message: `Student roster imported successfully. ${importedCount} ${importedCount === 1 ? 'record' : 'records'} saved.`,
    };

    return jsonResponse(200, result);
  } catch (err) {
    return handleError(err);
  }
};

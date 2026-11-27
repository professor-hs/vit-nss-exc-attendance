import type { Handler } from '@netlify/functions';
import {
  DEFAULT_SEMESTER_ID,
  type AdminStudentRecord,
  type PaginatedResponse,
  type StudentRosterEntry,
  type StudentSummaryDoc,
} from '../../shared/types';
import {
  buildStudentSummaryDocId,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, jsonResponse, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { getSemesterById } from './lib/semesters';
import {
  ensureSemesterExcReconciled,
  fetchDocsInChunks,
  isStudentInSemesterRoster,
} from './lib/summaries';

/**
 * Scalable, cursor-paginated Admin Student Records endpoint.
 * Handles 2,000–10,000+ students without loading all attendance histories:
 * - Page sizes of 25–50 records using indexed Firestore queries & opaque cursors.
 * - Uses Firestore `.count()` for accurate totals in O(1) read cost.
 * - Supports prefix search by registration number, email search, and attendance % filters.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'view_students',
    });

    const policy = await getAttendancePolicy();
    const semesterId =
      event.queryStringParameters?.semesterId?.trim().toLowerCase() ||
      policy.activeSemesterId;
    const search = (event.queryStringParameters?.search ?? '').trim();
    const facultyId = (event.queryStringParameters?.facultyId ?? '').trim().toLowerCase();
    const pctFilter = (event.queryStringParameters?.pctFilter ?? 'ALL').trim();
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

    const db = getAdminDb();
    await ensureSemesterExcReconciled(semesterId);
    const semesterDoc = await getSemesterById(semesterId);
    const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;

    // Path A: When filtering by attendance percentage bucket, query indexed `studentSummaries`
    if (pctFilter !== 'ALL' && !search) {
      let baseQuery = db
        .collection('studentSummaries')
        .where('semesterId', '==', semesterId);

      if (facultyId && facultyId !== 'all') {
        baseQuery = baseQuery.where('facultyId', '==', facultyId);
      }

      if (pctFilter === '75+') {
        baseQuery = baseQuery.where('attendancePercentage', '>=', 75);
      } else if (pctFilter === '50-74') {
        baseQuery = baseQuery
          .where('attendancePercentage', '>=', 50)
          .where('attendancePercentage', '<', 75);
      } else if (pctFilter === '<50') {
        baseQuery = baseQuery.where('attendancePercentage', '<', 50);
      } else if (pctFilter === '0') {
        baseQuery = baseQuery.where('attendancePercentage', '==', 0);
      }

      const countSnap = await baseQuery.count().get();
      let orderedQuery = baseQuery
        .orderBy('attendancePercentage', 'desc')
        .orderBy('registrationNumber', 'asc');

      if (cursorValues && cursorValues.length === 2) {
        orderedQuery = orderedQuery.startAfter(cursorValues[0], cursorValues[1]);
      }

      const snap = await orderedQuery.limit(pageSize + 1).get();
      const hasMore = snap.docs.length > pageSize;
      const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

      const items: AdminStudentRecord[] = pageDocs.map((doc) => {
        const s = doc.data() as StudentSummaryDoc;
        return {
          registrationNumber: s.registrationNumber,
          studentName: s.studentName || '',
          programme: s.programme || '',
          email: s.email,
          facultyId: s.facultyId || '',
          facultyName: s.facultyName || '',
          department: s.department || '',
          academicYear: s.academicYear || '',
          semesterId: s.semesterId,
          isActive: s.isActive !== false,
          isVerified: Boolean(s.isVerified),
          linkedUid: s.linkedUid ?? null,
          eventsAttended: s.eventsAttended ?? 0,
          totalCreditHours: s.totalCreditHours ?? 0,
          attendancePercentage: s.attendancePercentage ?? 0,
          eligibleEventsCount: eligibleEventCount,
          lastUpdated: s.lastUpdated,
        };
      });

      const lastItem = items[items.length - 1];
      const nextCursor =
        hasMore && lastItem
          ? encodeCursor([lastItem.attendancePercentage, lastItem.registrationNumber])
          : null;

      const response: PaginatedResponse<AdminStudentRecord> = {
        items,
        totalCount: countSnap.data().count,
        pageSize,
        nextCursor,
        hasMore,
      };
      return jsonResponse(200, response);
    }

    // Path B (Non-Fall Semesters): strictly read EXC students registered in this semester's roster
    // joined with O(pageSize) `studentSummaries` (never shows stray non-roster attendance records!)
    const isEmailSearch = search.includes('@');
    if (semesterId !== DEFAULT_SEMESTER_ID) {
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
      const pageEntries = filtered.slice(offset, offset + pageSize);
      const hasMore = offset + pageSize < totalCount;
      const nextCursor = hasMore ? encodeCursor([offset + pageSize]) : null;

      const summaryIds = pageEntries.map((r) =>
        buildStudentSummaryDocId(semesterId, r.registrationNumber)
      );
      const summaryMap = await fetchDocsInChunks<StudentSummaryDoc>('studentSummaries', summaryIds);

      const items: AdminStudentRecord[] = pageEntries.map((entry) => {
        const summary = summaryMap.get(
          buildStudentSummaryDocId(semesterId, entry.registrationNumber)
        );
        return {
          registrationNumber: entry.registrationNumber,
          studentName: entry.studentName || summary?.studentName || '',
          programme: entry.programme || summary?.programme || '',
          email: entry.email || '',
          facultyId: entry.facultyId || '',
          facultyName: entry.facultyName || '',
          department: entry.department || summary?.department || '',
          academicYear: entry.academicYear || summary?.academicYear || '',
          semesterId,
          isActive: entry.isActive !== false,
          isVerified: Boolean(entry.linkedUid),
          linkedUid: entry.linkedUid ?? null,
          eventsAttended: summary?.eventsAttended ?? 0,
          totalCreditHours: summary?.totalCreditHours ?? 0,
          attendancePercentage: summary?.attendancePercentage ?? 0,
          eligibleEventsCount: eligibleEventCount,
          lastUpdated: summary?.lastUpdated,
        };
      });

      return jsonResponse(200, {
        items,
        totalCount,
        pageSize,
        nextCursor,
        hasMore,
      } satisfies PaginatedResponse<AdminStudentRecord>);
    }

    // Path C (Fall Semester): cursor-paginated over `studentRoster` joined with O(pageSize)
    // `studentSummaries` batch lookup so 100% of existing Fall records are always visible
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

    const rosterEntries: StudentRosterEntry[] = pageDocs
      .map((doc) => ({
        ...(doc.data() as StudentRosterEntry),
        registrationNumber: doc.id,
      }))
      .filter(
        (entry) =>
          !entry.semesterId ||
          entry.semesterId === DEFAULT_SEMESTER_ID ||
          Boolean(entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) ||
          Boolean(entry.semesterIds?.includes(DEFAULT_SEMESTER_ID))
      );

    // Batch-fetch ONLY this page's 25–50 summary docs (zero full-collection scans)
    const summaryIds = rosterEntries.map((r) =>
      buildStudentSummaryDocId(semesterId, r.registrationNumber)
    );
    const summaryMap = await fetchDocsInChunks<StudentSummaryDoc>(
      'studentSummaries',
      summaryIds
    );

    const items: AdminStudentRecord[] = rosterEntries.map((entry) => {
      const summaryId = buildStudentSummaryDocId(semesterId, entry.registrationNumber);
      const summary = summaryMap.get(summaryId);

      return {
        registrationNumber: entry.registrationNumber,
        studentName: entry.studentName || summary?.studentName || '',
        programme: entry.programme || summary?.programme || '',
        email: entry.email,
        facultyId: entry.facultyId || summary?.facultyId || '',
        facultyName: entry.facultyName || summary?.facultyName || '',
        department: entry.department || summary?.department || '',
        academicYear: entry.academicYear || summary?.academicYear || '',
        semesterId,
        isActive: entry.isActive !== false,
        isVerified: Boolean(entry.linkedUid),
        linkedUid: entry.linkedUid ?? null,
        eventsAttended: summary?.eventsAttended ?? 0,
        totalCreditHours: summary?.totalCreditHours ?? 0,
        attendancePercentage: summary?.attendancePercentage ?? 0,
        eligibleEventsCount: eligibleEventCount,
        lastUpdated: summary?.lastUpdated,
      };
    });

    const lastDoc = pageDocs[pageDocs.length - 1];
    const lastRaw = lastDoc ? (lastDoc.data() as StudentRosterEntry) : null;
    const nextCursor =
      hasMore && lastDoc
        ? encodeCursor([isEmailSearch ? (lastRaw?.email ?? '') : lastDoc.id])
        : null;

    const response: PaginatedResponse<AdminStudentRecord> = {
      items,
      totalCount,
      pageSize,
      nextCursor,
      hasMore,
    };

    return jsonResponse(200, response);
  } catch (err) {
    return handleError(err);
  }
};

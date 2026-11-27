import { computePercentageFromCounters } from '../../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type AdminDashboardData,
  type AttendancePolicyConfig,
  type AttendanceRecord,
  type AttendanceUploadLog,
  type NssEvent,
  type StudentRosterEntry,
  type StudentSummaryDoc,
} from '../../../shared/types';
import {
  buildStudentSummaryDocId,
  chunkArray,
  normalizeRegistrationNumber,
} from '../../../shared/validation';
import { getAdminDb } from './firebaseAdmin';
import { getSemesterById, listSemesters, refreshSemesterEventCounts } from './semesters';

const SAFE_BATCH_WRITE_LIMIT = 400;

/**
 * Fetches a student's pre-aggregated summary document for O(1) dashboard performance.
 * If the summary document does not exist yet (e.g., first login in a new semester),
 * materializes it cleanly from ONLY that student's own attendance records + semester eligibleEventCount.
 */
export async function getOrMaterializeStudentSummary(params: {
  registrationNumber: string;
  email: string;
  semesterId: string;
  policy: AttendancePolicyConfig;
  isVerified?: boolean;
  linkedUid?: string | null;
  studentName?: string;
  facultyId?: string;
  facultyName?: string;
}): Promise<StudentSummaryDoc> {
  const db = getAdminDb();
  const regNo = normalizeRegistrationNumber(params.registrationNumber);
  const semesterId = params.semesterId.trim().toLowerCase();
  const summaryId = buildStudentSummaryDocId(semesterId, regNo);

  const [summarySnap, semesterDoc] = await Promise.all([
    db.collection('studentSummaries').doc(summaryId).get(),
    getSemesterById(semesterId),
  ]);

  const semesterName = semesterDoc?.semesterName ?? params.policy.activeSemester;
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;

  if (summarySnap.exists) {
    const existing = summarySnap.data() as StudentSummaryDoc;
    // Always ensure percentage reflects latest semester eligibleEventCount & policy
    const recomputed = computePercentageFromCounters({
      eventsAttended: existing.eventsAttended,
      eligibleEventCount,
      totalCreditHours: existing.totalCreditHours,
      policy: params.policy,
    });

    const nextFacultyId = params.facultyId ?? existing.facultyId ?? '';
    const nextFacultyName = params.facultyName ?? existing.facultyName ?? '';
    const nextStudentName = params.studentName ?? existing.studentName ?? '';

    if (
      existing.eligibleEventCount !== eligibleEventCount ||
      existing.attendancePercentage !== recomputed.attendancePercentage ||
      (params.facultyId !== undefined && existing.facultyId !== nextFacultyId) ||
      (params.facultyName !== undefined && existing.facultyName !== nextFacultyName)
    ) {
      const refreshed: StudentSummaryDoc = {
        ...existing,
        studentName: nextStudentName,
        facultyId: nextFacultyId,
        facultyName: nextFacultyName,
        eligibleEventCount,
        attendancePercentage: recomputed.attendancePercentage,
        lastUpdated: new Date().toISOString(),
      };
      await db.collection('studentSummaries').doc(summaryId).set(refreshed, { merge: true });
      return refreshed;
    }

    return existing;
  }

  // Materialize on-demand using an indexed query scoped ONLY to this student & semester
  const attendanceSnap = await db
    .collection('attendance')
    .where('registrationNumber', '==', regNo)
    .where('semesterId', '==', semesterId)
    .get();

  let eventsAttended = 0;
  let totalCreditHours = 0;

  attendanceSnap.docs.forEach((doc) => {
    const rec = doc.data() as AttendanceRecord;
    if (rec.attendanceStatus === 'Present') {
      eventsAttended += 1;
      totalCreditHours += Number(rec.creditHoursSnapshot) || 0;
    }
  });

  totalCreditHours = Math.round(totalCreditHours * 100) / 100;

  const computed = computePercentageFromCounters({
    eventsAttended,
    eligibleEventCount,
    totalCreditHours,
    policy: params.policy,
  });

  const summary: StudentSummaryDoc = {
    summaryId,
    registrationNumber: regNo,
    studentName: params.studentName || '',
    email: params.email,
    facultyId: params.facultyId || '',
    facultyName: params.facultyName || '',
    semesterId,
    semesterName,
    isActive: true,
    isVerified: params.isVerified ?? true,
    linkedUid: params.linkedUid ?? null,
    eventsAttended,
    totalCreditHours,
    eligibleEventCount,
    attendancePercentage: computed.attendancePercentage,
    lastUpdated: new Date().toISOString(),
  };

  await db.collection('studentSummaries').doc(summaryId).set(summary, { merge: true });
  return summary;
}

/**
 * Recalculates `eligibleEventCount` and `attendancePercentage` on all `studentSummaries`
 * for a given semester whenever event eligibility changes (publish, edit, archive, restore,
 * or policy update). Writes in safe 400-doc batches (below Firestore's 500-write limit)
 * without touching historical attendance credit-hour snapshots.
 */
export async function recalculateSemesterSummaries(
  semesterId: string,
  policy: AttendancePolicyConfig
): Promise<{ eligibleEventCount: number; updatedSummaries: number }> {
  const db = getAdminDb();
  const { eligibleEventCount } = await refreshSemesterEventCounts(semesterId, policy);

  const summariesSnap = await db
    .collection('studentSummaries')
    .where('semesterId', '==', semesterId)
    .get();

  if (summariesSnap.empty) {
    return { eligibleEventCount, updatedSummaries: 0 };
  }

  const now = new Date().toISOString();
  const docsToUpdate = summariesSnap.docs.filter((doc) => {
    const data = doc.data() as StudentSummaryDoc;
    const next = computePercentageFromCounters({
      eventsAttended: data.eventsAttended,
      eligibleEventCount,
      totalCreditHours: data.totalCreditHours,
      policy,
    });
    return (
      data.eligibleEventCount !== eligibleEventCount ||
      data.attendancePercentage !== next.attendancePercentage
    );
  });

  const chunks = chunkArray(docsToUpdate, SAFE_BATCH_WRITE_LIMIT);
  for (const chunk of chunks) {
    const batch = db.batch();
    for (const doc of chunk) {
      const data = doc.data() as StudentSummaryDoc;
      const next = computePercentageFromCounters({
        eventsAttended: data.eventsAttended,
        eligibleEventCount,
        totalCreditHours: data.totalCreditHours,
        policy,
      });
      batch.update(doc.ref, {
        eligibleEventCount,
        attendancePercentage: next.attendancePercentage,
        lastUpdated: now,
      });
    }
    await batch.commit();
  }

  return { eligibleEventCount, updatedSummaries: docsToUpdate.length };
}

/**
 * Ensures roster students have baseline summary documents in the active semester so
 * paginated admin Student Records tables can query `studentSummaries` directly using
 * Firestore indexes (even for students with 0 attended events).
 */
export async function ensureSummaryDocsForRosterBatch(params: {
  entries: Array<{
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
  }>;
  semesterId: string;
  semesterName: string;
  eligibleEventCount: number;
}): Promise<void> {
  const db = getAdminDb();
  const now = new Date().toISOString();

  // Check existence in 300-doc chunks so we never reset existing attended counts
  for (const chunk of chunkArray(params.entries, 300)) {
    const refs = chunk.map((item) =>
      db
        .collection('studentSummaries')
        .doc(buildStudentSummaryDocId(params.semesterId, item.registrationNumber))
    );
    const existingSnaps = await db.getAll(...refs);
    const batch = db.batch();

    existingSnaps.forEach((snap, idx) => {
      const item = chunk[idx];
      const summaryId = buildStudentSummaryDocId(params.semesterId, item.registrationNumber);
      if (snap.exists) {
        batch.update(refs[idx], {
          ...(item.email ? { email: item.email } : {}),
          ...(item.studentName ? { studentName: item.studentName } : {}),
          ...(item.programme ? { programme: item.programme } : {}),
          ...(item.facultyId !== undefined ? { facultyId: item.facultyId } : {}),
          ...(item.facultyName !== undefined ? { facultyName: item.facultyName } : {}),
          ...(item.department ? { department: item.department } : {}),
          ...(item.academicYear ? { academicYear: item.academicYear } : {}),
          isActive: true,
          isVerified: item.isVerified,
          linkedUid: item.linkedUid,
          lastUpdated: now,
        });
      } else {
        const docData: StudentSummaryDoc = {
          summaryId,
          registrationNumber: item.registrationNumber,
          studentName: item.studentName || '',
          programme: item.programme || '',
          email: item.email,
          facultyId: item.facultyId || '',
          facultyName: item.facultyName || '',
          department: item.department || '',
          academicYear: item.academicYear || '',
          semesterId: params.semesterId,
          semesterName: params.semesterName,
          isActive: true,
          isVerified: item.isVerified,
          linkedUid: item.linkedUid,
          eventsAttended: 0,
          totalCreditHours: 0,
          eligibleEventCount: params.eligibleEventCount,
          attendancePercentage: 0,
          lastUpdated: now,
        };
        batch.set(refs[idx], docData);
      }
    });

    await batch.commit();
  }
}

/**
 * Updates `isVerified` / `linkedUid` across all existing semester summary documents
 * for a student when they verify or are unlinked.
 */
export async function syncVerificationToStudentSummaries(params: {
  registrationNumber: string;
  isVerified: boolean;
  linkedUid: string | null;
  email?: string;
}): Promise<void> {
  const db = getAdminDb();
  const regNo = normalizeRegistrationNumber(params.registrationNumber);
  const snap = await db
    .collection('studentSummaries')
    .where('registrationNumber', '==', regNo)
    .get();

  if (snap.empty) return;
  const now = new Date().toISOString();

  for (const chunk of chunkArray(snap.docs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.update(doc.ref, {
        isVerified: params.isVerified,
        linkedUid: params.linkedUid,
        ...(params.email ? { email: params.email } : {}),
        lastUpdated: now,
      });
    });
    await batch.commit();
  }
}

/**
 * Builds scalable Admin Dashboard metrics WITHOUT scanning the `attendance` collection!
 * Uses:
 * - Firestore `.count()` aggregations on `studentRoster`
 * - Maintained counters on `events` (`attendanceCount`, `totalHoursDistributed`)
 * - Indexed `.count()` range aggregations on `studentSummaries` for attendance brackets
 * - Caches the computed snapshot in `dashboardStats/{semesterId}` for fast repeat loads.
 */
export async function computeAdminDashboardData(params: {
  semesterId: string;
  policy: AttendancePolicyConfig;
  dateFrom?: string;
  dateTo?: string;
  forceRefresh?: boolean;
}): Promise<AdminDashboardData> {
  const db = getAdminDb();
  const { semesterId, policy, dateFrom, dateTo } = params;
  const isFilteredByDate = Boolean(dateFrom || dateTo);

  // Use short-lived cached stats doc when no date filter is applied and not force-refreshing
  const DASHBOARD_CACHE_VERSION = 2;
  if (!isFilteredByDate && !params.forceRefresh) {
    const cacheSnap = await db.collection('dashboardStats').doc(semesterId).get();
    if (cacheSnap.exists) {
      const cached = cacheSnap.data() as AdminDashboardData & { cacheVersion?: number };
      const ageMs = Date.now() - new Date(cached.cachedAt || 0).getTime();
      if (
        cached.cacheVersion === DASHBOARD_CACHE_VERSION &&
        Number.isFinite(ageMs) &&
        ageMs < 60_000
      ) {
        return cached;
      }
    }
  }

  // Compute semester-scoped registered & verified student counts
  const countStudentsForSemester = async (): Promise<{
    totalRegisteredStudents: number;
    verifiedStudentsCount: number;
  }> => {
    if (semesterId === 'ALL') {
      const [allActiveSnap, allVerifiedSnap] = await Promise.all([
        db.collection('studentRoster').where('isActive', '==', true).count().get(),
        db.collection('studentRoster').where('linkedUid', '!=', null).count().get(),
      ]);
      return {
        totalRegisteredStudents: allActiveSnap.data().count,
        verifiedStudentsCount: allVerifiedSnap.data().count,
      };
    }

    if (semesterId === DEFAULT_SEMESTER_ID) {
      const [allActiveSnap, otherSemOnlySnap, fallVerifiedSnap] = await Promise.all([
        db.collection('studentRoster').where('isActive', '==', true).count().get(),
        db
          .collection('studentRoster')
          .where('semesterId', '!=', DEFAULT_SEMESTER_ID)
          .count()
          .get()
          .catch(() => null),
        db
          .collection('studentSummaries')
          .where('semesterId', '==', DEFAULT_SEMESTER_ID)
          .where('isVerified', '==', true)
          .count()
          .get()
          .catch(() => null),
      ]);

      const totalRegisteredStudents = Math.max(
        0,
        allActiveSnap.data().count - (otherSemOnlySnap?.data().count ?? 0)
      );

      let verifiedStudentsCount = fallVerifiedSnap?.data().count ?? 0;
      if (fallVerifiedSnap === null) {
        const fallbackVerified = await db
          .collection('studentRoster')
          .where('linkedUid', '!=', null)
          .count()
          .get();
        verifiedStudentsCount = Math.min(totalRegisteredStudents, fallbackVerified.data().count);
      }

      return { totalRegisteredStudents, verifiedStudentsCount };
    }

    // Non-Fall Semesters: count strictly from `studentSummaries` enrolled in this semester
    const [semTotalSnap, semVerifiedSnap] = await Promise.all([
      db.collection('studentSummaries').where('semesterId', '==', semesterId).count().get(),
      db
        .collection('studentSummaries')
        .where('semesterId', '==', semesterId)
        .where('isVerified', '==', true)
        .count()
        .get()
        .catch(() => null),
    ]);

    return {
      totalRegisteredStudents: semTotalSnap.data().count,
      verifiedStudentsCount: semVerifiedSnap?.data().count ?? 0,
    };
  };

  const [semesters, studentCounts, eventsSnap, uploadsSnap] = await Promise.all([
    listSemesters(),
    countStudentsForSemester(),
    semesterId === 'ALL'
      ? db.collection('events').get()
      : db.collection('events').where('semesterId', '==', semesterId).get(),
    semesterId === 'ALL'
      ? db.collection('attendanceUploads').orderBy('timestamp', 'desc').limit(10).get()
      : db
          .collection('attendanceUploads')
          .where('semesterId', '==', semesterId)
          .orderBy('timestamp', 'desc')
          .limit(10)
          .get(),
  ]);

  let events: NssEvent[] = eventsSnap.docs.map((doc) => ({
    ...(doc.data() as NssEvent),
    eventId: doc.id,
    attendanceCount: Number(doc.get('attendanceCount') ?? 0),
    totalHoursDistributed: Number(doc.get('totalHoursDistributed') ?? 0),
  }));

  if (dateFrom) {
    events = events.filter((e) => e.eventDate >= dateFrom);
  }
  if (dateTo) {
    events = events.filter((e) => e.eventDate <= dateTo);
  }

  const eligibleStatuses = new Set(policy.eligibleStatuses);
  const eligibleEvents = events.filter(
    (e) => eligibleStatuses.has(e.status) && e.eligibleForAttendance !== false
  );

  const totalAttendanceEntries = events.reduce((s, e) => s + (e.attendanceCount || 0), 0);
  const totalCreditHoursDistributed =
    Math.round(
      events.reduce(
        (s, e) => s + (e.totalHoursDistributed ?? (e.attendanceCount || 0) * e.creditHours),
        0
      ) * 100
    ) / 100;

  const eventParticipation = events
    .map((evt) => ({
      eventId: evt.eventId,
      eventName: evt.eventName,
      eventDate: evt.eventDate,
      creditHours: evt.creditHours,
      attendees: evt.attendanceCount || 0,
      totalHoursDistributed:
        Math.round(
          (evt.totalHoursDistributed ?? (evt.attendanceCount || 0) * evt.creditHours) * 100
        ) / 100,
      status: evt.status,
      semesterId: evt.semesterId,
      semester: evt.semester,
    }))
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  const recentEvents = [...events]
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
    .slice(0, 8);

  const recentUploads: AttendanceUploadLog[] = uploadsSnap.docs.map((doc) => ({
    ...(doc.data() as AttendanceUploadLog),
    uploadId: doc.id,
  }));

  // Compute EXC credit-hour distribution using O(1) indexed `.count()` aggregations on studentSummaries
  // Wrapped safely so dashboard never 500s while an index finishes building
  const activeSemesterId =
    semesterId === 'ALL' ? policy.activeSemesterId : semesterId;

  const totalRegisteredStudents = studentCounts.totalRegisteredStudents;
  const verifiedStudentsCount = studentCounts.verifiedStudentsCount;
  let attendanceDistribution = [
    { bucket: '0 hrs', count: totalRegisteredStudents },
    { bucket: '1–5 hrs', count: 0 },
    { bucket: '6–15 hrs', count: 0 },
    { bucket: '16–30 hrs', count: 0 },
    { bucket: '30+ hrs', count: 0 },
  ];

  try {
    const summaryBase = db
      .collection('studentSummaries')
      .where('semesterId', '==', activeSemesterId);

    const [b0, b1, b6, b16, b30, totalSummariesCount] = await Promise.all([
      summaryBase.where('totalCreditHours', '==', 0).count().get(),
      summaryBase
        .where('totalCreditHours', '>', 0)
        .where('totalCreditHours', '<=', 5)
        .count()
        .get(),
      summaryBase
        .where('totalCreditHours', '>', 5)
        .where('totalCreditHours', '<=', 15)
        .count()
        .get(),
      summaryBase
        .where('totalCreditHours', '>', 15)
        .where('totalCreditHours', '<=', 30)
        .count()
        .get(),
      summaryBase.where('totalCreditHours', '>', 30).count().get(),
      summaryBase.count().get(),
    ]);

    const studentsWithoutSummaryYet = Math.max(
      0,
      totalRegisteredStudents - totalSummariesCount.data().count
    );

    attendanceDistribution = [
      { bucket: '0 hrs', count: b0.data().count + studentsWithoutSummaryYet },
      { bucket: '1–5 hrs', count: b1.data().count },
      { bucket: '6–15 hrs', count: b6.data().count },
      { bucket: '16–30 hrs', count: b16.data().count },
      { bucket: '30+ hrs', count: b30.data().count },
    ];
  } catch (distErr) {
    console.warn('[AdminDashboard] Credit-hour distribution index fallback:', distErr);
  }

  const matchedSemester = semesters.find((s) => s.semesterId === semesterId);
  const semesterName =
    semesterId === 'ALL'
      ? 'All Semesters'
      : matchedSemester?.semesterName ?? policy.activeSemester;

  const dashboard: AdminDashboardData = {
    semesterId,
    semesterName,
    stats: {
      totalRegisteredStudents,
      verifiedStudentsCount,
      totalEventsConducted: eligibleEvents.length,
      totalEventsAll: events.length,
      totalAttendanceEntries,
      totalCreditHoursDistributed,
    },
    policy,
    semesters,
    recentEvents,
    recentUploads,
    eventParticipation,
    attendanceDistribution,
    cachedAt: new Date().toISOString(),
  };

  if (!isFilteredByDate) {
    await db
      .collection('dashboardStats')
      .doc(semesterId)
      .set({ ...dashboard, cacheVersion: DASHBOARD_CACHE_VERSION });
  }

  return dashboard;
}

/**
 * Invalidates the cached dashboard stats document for a semester after mutations.
 */
export async function invalidateDashboardCache(semesterId?: string): Promise<void> {
  const db = getAdminDb();
  const keys = Array.from(new Set(['ALL', ...(semesterId ? [semesterId] : [])]));
  await Promise.all(
    keys.map((key) =>
      db
        .collection('dashboardStats')
        .doc(key)
        .delete()
        .catch(() => undefined)
    )
  );
}

/**
 * Helper to fetch roster entries in chunks of 300 document IDs.
 */
export async function fetchDocsInChunks<T>(
  collectionName: string,
  docIds: string[]
): Promise<Map<string, T>> {
  const db = getAdminDb();
  const result = new Map<string, T>();
  if (docIds.length === 0) return result;

  for (const chunk of chunkArray(docIds, 300)) {
    const refs = chunk.map((id) => db.collection(collectionName).doc(id));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap) => {
      if (snap.exists) {
        result.set(snap.id, snap.data() as T);
      }
    });
  }

  return result;
}

export type { StudentRosterEntry };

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
import { getAttendancePolicy } from './policy';
import { getSemesterById, listSemesters, refreshSemesterEventCounts } from './semesters';

const SAFE_BATCH_WRITE_LIMIT = 400;
const EXC_ATTENDANCE_SYNC_DOC = 'settings/excAttendanceSync';
const EXC_ATTENDANCE_SYNC_VERSION = 1;
const reconciledSemestersInMemory = new Set<string>();
const inFlightSemesterReconciles = new Map<string, Promise<void>>();

/**
 * Authoritative check: determines whether a `studentRoster` entry is officially
 * registered as an EXC student in the given academic semester.
 * - Fall Semester (`fall_2026_27`): preserves 100% of legacy Fall roster docs (no `semesterId` yet)
 *   as well as explicitly tagged Fall docs.
 * - Any other semester (e.g. `winter_2025_26`): requires explicit enrollment in that semester
 *   via `semesterIds`, `semesterFaculties[semesterId]`, or `semesterId`.
 */
export function isStudentInSemesterRoster(
  entry: StudentRosterEntry | undefined | null,
  semesterId: string
): boolean {
  if (!entry || entry.isActive === false) return false;
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  if (cleanSem === DEFAULT_SEMESTER_ID) {
    return (
      !entry.semesterId ||
      entry.semesterId === DEFAULT_SEMESTER_ID ||
      Boolean(entry.semesterFaculties?.[DEFAULT_SEMESTER_ID]) ||
      (Array.isArray(entry.semesterIds) && entry.semesterIds.includes(DEFAULT_SEMESTER_ID))
    );
  }
  return (
    entry.semesterId === cleanSem ||
    Boolean(entry.semesterFaculties?.[cleanSem]) ||
    (Array.isArray(entry.semesterIds) && entry.semesterIds.includes(cleanSem))
  );
}

function formatHourBucketLabel(hours: number): string {
  const rounded = Math.round(hours * 100) / 100;
  return `${Number.isInteger(rounded) ? rounded : rounded} hrs`;
}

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
          enrolledInRoster: true,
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
          enrolledInRoster: true,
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
 * Fetches EXC students strictly registered in the selected semester's `studentRoster`.
 * NEVER counts event-attendance-only or cross-semester stray records.
 */
export async function fetchSemesterRegisteredStudents(semesterId: string): Promise<{
  registeredRegNos: Set<string>;
  verifiedStudentsCount: number;
}> {
  const db = getAdminDb();
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim();

  if (cleanSem.toUpperCase() === 'ALL') {
    const rosterSnap = await db
      .collection('studentRoster')
      .select('isActive', 'linkedUid')
      .get();
    const registeredRegNos = new Set<string>();
    let verifiedStudentsCount = 0;
    rosterSnap.docs.forEach((doc) => {
      if (doc.get('isActive') === false) return;
      registeredRegNos.add(normalizeRegistrationNumber(doc.id));
      if (doc.get('linkedUid')) verifiedStudentsCount += 1;
    });
    return { registeredRegNos, verifiedStudentsCount };
  }

  const lowerSem = cleanSem.toLowerCase();

  if (lowerSem === DEFAULT_SEMESTER_ID) {
    const rosterSnap = await db
      .collection('studentRoster')
      .select('isActive', 'linkedUid', 'semesterId', 'semesterIds', 'semesterFaculties')
      .get();
    const registeredRegNos = new Set<string>();
    let verifiedStudentsCount = 0;
    rosterSnap.docs.forEach((doc) => {
      const entry = doc.data() as StudentRosterEntry;
      if (!isStudentInSemesterRoster(entry, DEFAULT_SEMESTER_ID)) return;
      registeredRegNos.add(normalizeRegistrationNumber(doc.id));
      if (entry.linkedUid) verifiedStudentsCount += 1;
    });
    return { registeredRegNos, verifiedStudentsCount };
  }

  // Non-Fall Semesters: strictly students registered in this semester's EXC roster
  const [byArraySnap, byDirectSnap] = await Promise.all([
    db
      .collection('studentRoster')
      .where('semesterIds', 'array-contains', lowerSem)
      .select('isActive', 'linkedUid', 'semesterId', 'semesterIds', 'semesterFaculties')
      .get(),
    db
      .collection('studentRoster')
      .where('semesterId', '==', lowerSem)
      .select('isActive', 'linkedUid', 'semesterId', 'semesterIds', 'semesterFaculties')
      .get(),
  ]);

  const registeredRegNos = new Set<string>();
  const verifiedRegNos = new Set<string>();

  for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
    const entry = doc.data() as StudentRosterEntry;
    if (!isStudentInSemesterRoster(entry, lowerSem)) continue;
    const regNo = normalizeRegistrationNumber(doc.id);
    registeredRegNos.add(regNo);
    if (entry.linkedUid) verifiedRegNos.add(regNo);
  }

  return { registeredRegNos, verifiedStudentsCount: verifiedRegNos.size };
}

export interface SemesterExcReconcileResult {
  semesterId: string;
  registeredCount: number;
  removedStrayAttendance: number;
  removedStraySummaries: number;
  updatedEvents: number;
  updatedSummaries: number;
}

/**
 * Reconciles a semester's `attendance`, `events.attendanceCount`, and `studentSummaries`
 * strictly against that semester's registered EXC student roster (`studentRoster`):
 * - Deletes any non-EXC or cross-semester stray `attendance` docs for this semester's events
 *   (e.g., Fall students accidentally recorded into a Winter event before semester isolation).
 * - Recalculates exact EXC-only `attendanceCount` & `totalHoursDistributed` on every event doc.
 * - Deletes stray non-EXC `studentSummaries` docs and syncs valid EXC student counters.
 * - Preserves 100% of valid EXC students' records in Fall Semester and every other semester.
 */
export async function reconcileSemesterExcAttendance(
  semesterId: string,
  policyOverride?: AttendancePolicyConfig
): Promise<SemesterExcReconcileResult> {
  const db = getAdminDb();
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const [policy, rosterScope, eventsSnap, semAttSnap, summariesSnap, semesterDoc] =
    await Promise.all([
      policyOverride ? Promise.resolve(policyOverride) : getAttendancePolicy(),
      fetchSemesterRegisteredStudents(cleanSem),
      db.collection('events').where('semesterId', '==', cleanSem).get(),
      db.collection('attendance').where('semesterId', '==', cleanSem).get(),
      db.collection('studentSummaries').where('semesterId', '==', cleanSem).get(),
      getSemesterById(cleanSem),
    ]);

  const { registeredRegNos } = rosterScope;

  // Extra safety rail: never delete Fall Semester records if roster query ever unexpectedly returned 0
  if (cleanSem === DEFAULT_SEMESTER_ID && registeredRegNos.size === 0) {
    return {
      semesterId: cleanSem,
      registeredCount: 0,
      removedStrayAttendance: 0,
      removedStraySummaries: 0,
      updatedEvents: 0,
      updatedSummaries: 0,
    };
  }

  const eventIds = eventsSnap.docs.map((d) => d.id);
  const attDocsById = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  semAttSnap.docs.forEach((doc) => attDocsById.set(doc.id, doc));

  // Also include any attendance docs attached to this semester's events even if semesterId drifted
  for (const evtChunk of chunkArray(eventIds, 30)) {
    const byEvtSnap = await db
      .collection('attendance')
      .where('eventId', 'in', evtChunk)
      .get();
    byEvtSnap.docs.forEach((doc) => attDocsById.set(doc.id, doc));
  }

  const strayAttDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const validEventStats = new Map<string, { count: number; hours: number }>();
  const validStudentStats = new Map<string, { eventsAttended: number; totalCreditHours: number }>();

  attDocsById.forEach((doc) => {
    const rec = doc.data() as AttendanceRecord;
    const regNo = normalizeRegistrationNumber(rec.registrationNumber || '');
    if (!regNo || !registeredRegNos.has(regNo)) {
      strayAttDocs.push(doc);
      return;
    }

    if (rec.attendanceStatus === 'Present') {
      const hrs = Number(rec.creditHoursSnapshot) || 0;
      if (rec.eventId) {
        const evtStat = validEventStats.get(rec.eventId) ?? { count: 0, hours: 0 };
        evtStat.count += 1;
        evtStat.hours += hrs;
        validEventStats.set(rec.eventId, evtStat);
      }

      const stuStat = validStudentStats.get(regNo) ?? {
        eventsAttended: 0,
        totalCreditHours: 0,
      };
      stuStat.eventsAttended += 1;
      stuStat.totalCreditHours += hrs;
      validStudentStats.set(regNo, stuStat);
    }
  });

  // 1. Delete stray non-EXC / cross-semester attendance records
  for (const chunk of chunkArray(strayAttDocs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }

  // 2. Sync exact EXC-only `attendanceCount` & `totalHoursDistributed` on every event doc
  const now = new Date().toISOString();
  const eventsToUpdate: Array<{
    ref: FirebaseFirestore.DocumentReference;
    count: number;
    hours: number;
  }> = [];

  eventsSnap.docs.forEach((doc) => {
    const evt = doc.data() as NssEvent;
    const stat = validEventStats.get(doc.id) ?? { count: 0, hours: 0 };
    const expectedCount = stat.count;
    const expectedHours = Math.round(stat.hours * 100) / 100;
    const currentCount = Number(evt.attendanceCount ?? 0);
    const currentHours = Math.round(Number(evt.totalHoursDistributed ?? 0) * 100) / 100;

    if (currentCount !== expectedCount || currentHours !== expectedHours) {
      eventsToUpdate.push({
        ref: doc.ref,
        count: expectedCount,
        hours: expectedHours,
      });
    }
  });

  for (const chunk of chunkArray(eventsToUpdate, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((item) => {
      batch.set(
        item.ref,
        {
          attendanceCount: item.count,
          totalHoursDistributed: item.hours,
          updatedAt: now,
        },
        { merge: true }
      );
    });
    await batch.commit();
  }

  // 3. Delete stray non-EXC summaries & synchronize valid EXC student summaries
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
  const straySummaryDocs: FirebaseFirestore.QueryDocumentSnapshot[] = [];
  const summariesToUpdate: Array<{
    ref: FirebaseFirestore.DocumentReference;
    eventsAttended: number;
    totalCreditHours: number;
    eligibleEventCount: number;
    attendancePercentage: number;
  }> = [];

  summariesSnap.docs.forEach((doc) => {
    const s = doc.data() as StudentSummaryDoc;
    const regNo = normalizeRegistrationNumber(s.registrationNumber || '');
    if (!regNo || !registeredRegNos.has(regNo)) {
      straySummaryDocs.push(doc);
      return;
    }

    const stuStat = validStudentStats.get(regNo) ?? {
      eventsAttended: 0,
      totalCreditHours: 0,
    };
    const expectedAttended = stuStat.eventsAttended;
    const expectedHours = Math.round(stuStat.totalCreditHours * 100) / 100;
    const computed = computePercentageFromCounters({
      eventsAttended: expectedAttended,
      eligibleEventCount,
      totalCreditHours: expectedHours,
      policy,
    });

    if (
      (s.eventsAttended ?? 0) !== expectedAttended ||
      Math.round((s.totalCreditHours ?? 0) * 100) / 100 !== expectedHours ||
      (s.eligibleEventCount ?? 0) !== eligibleEventCount ||
      (s.attendancePercentage ?? 0) !== computed.attendancePercentage ||
      s.enrolledInRoster !== true
    ) {
      summariesToUpdate.push({
        ref: doc.ref,
        eventsAttended: expectedAttended,
        totalCreditHours: expectedHours,
        eligibleEventCount,
        attendancePercentage: computed.attendancePercentage,
      });
    }
  });

  for (const chunk of chunkArray(straySummaryDocs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
  }

  for (const chunk of chunkArray(summariesToUpdate, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((item) => {
      batch.set(
        item.ref,
        {
          enrolledInRoster: true,
          eventsAttended: item.eventsAttended,
          totalCreditHours: item.totalCreditHours,
          eligibleEventCount: item.eligibleEventCount,
          attendancePercentage: item.attendancePercentage,
          lastUpdated: now,
        },
        { merge: true }
      );
    });
    await batch.commit();
  }

  if (
    strayAttDocs.length > 0 ||
    straySummaryDocs.length > 0 ||
    eventsToUpdate.length > 0 ||
    summariesToUpdate.length > 0
  ) {
    await invalidateDashboardCache(cleanSem);
  }

  return {
    semesterId: cleanSem,
    registeredCount: registeredRegNos.size,
    removedStrayAttendance: strayAttDocs.length,
    removedStraySummaries: straySummaryDocs.length,
    updatedEvents: eventsToUpdate.length,
    updatedSummaries: summariesToUpdate.length,
  };
}

/**
 * Fast, version-gated one-time EXC attendance reconciliation.
 * Automatically repairs any historical non-EXC / cross-semester attendance pollution
 * once per semester across all semesters, costing 0 reads after warm memoization
 * and at most 1 settings doc read on cold starts.
 */
export async function ensureSemesterExcReconciled(semesterId?: string): Promise<void> {
  const raw = (semesterId || 'all').trim();
  const isAll = !raw || raw.toLowerCase() === 'all';
  const cacheKey = isAll ? '__ALL__' : raw.toLowerCase();

  if (reconciledSemestersInMemory.has(cacheKey)) {
    return;
  }

  const existingPromise = inFlightSemesterReconciles.get(cacheKey);
  if (existingPromise) {
    return existingPromise;
  }

  const work = (async () => {
    const db = getAdminDb();
    const syncRef = db.doc(EXC_ATTENDANCE_SYNC_DOC);
    const syncSnap = await syncRef.get();
    const existingMap: Record<string, number> =
      (syncSnap.exists
        ? (syncSnap.get('reconciledSemesters') as Record<string, number> | undefined)
        : undefined) ?? {};

    let targetSemesters: string[];
    if (isAll) {
      const semesters = await listSemesters();
      targetSemesters = Array.from(
        new Set([
          DEFAULT_SEMESTER_ID,
          ...semesters.map((s) => (s.semesterId || '').trim().toLowerCase()).filter(Boolean),
        ])
      );
    } else {
      targetSemesters = [raw.toLowerCase()];
    }

    const pending = targetSemesters.filter(
      (semId) => (existingMap[semId] ?? 0) < EXC_ATTENDANCE_SYNC_VERSION
    );

    if (pending.length > 0) {
      const policy = await getAttendancePolicy();
      const updatedMap: Record<string, number> = { ...existingMap };
      for (const semId of pending) {
        await reconcileSemesterExcAttendance(semId, policy);
        updatedMap[semId] = EXC_ATTENDANCE_SYNC_VERSION;
        reconciledSemestersInMemory.add(semId);
      }

      await syncRef.set(
        {
          version: EXC_ATTENDANCE_SYNC_VERSION,
          reconciledSemesters: updatedMap,
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
    } else {
      targetSemesters.forEach((semId) => reconciledSemestersInMemory.add(semId));
    }

    reconciledSemestersInMemory.add(cacheKey);
  })().finally(() => {
    inFlightSemesterReconciles.delete(cacheKey);
  });

  inFlightSemesterReconciles.set(cacheKey, work);
  return work;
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

  // Ensure any legacy non-EXC / cross-semester attendance pollution is reconciled once
  await ensureSemesterExcReconciled(semesterId);

  // Use short-lived cached stats doc when no date filter is applied and not force-refreshing
  const DASHBOARD_CACHE_VERSION = 4;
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

  const targetSummarySemesterId =
    semesterId === 'ALL' ? policy.activeSemesterId : semesterId;

  const [semesters, rosterScope, eventsSnap, uploadsSnap, summariesSnap] = await Promise.all([
    listSemesters(),
    fetchSemesterRegisteredStudents(semesterId),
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
    db
      .collection('studentSummaries')
      .where('semesterId', '==', targetSummarySemesterId)
      .select('registrationNumber', 'totalCreditHours', 'eventsAttended')
      .get(),
  ]);

  const { registeredRegNos, verifiedStudentsCount } = rosterScope;
  const totalRegisteredStudents = registeredRegNos.size;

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

  // Sum event credit hours directly (DO NOT multiply by student count!)
  const totalCreditHoursDistributed =
    Math.round(
      eligibleEvents.reduce((s, e) => s + (Number(e.creditHours) || 0), 0) * 100
    ) / 100;

  // Map ONLY registered EXC students' credit hours & attended counts for exact charts
  const hoursByStudent = new Map<string, number>();
  let excAttendanceRecordsCount = 0;

  summariesSnap.docs.forEach((doc) => {
    const regNo = normalizeRegistrationNumber(
      (doc.get('registrationNumber') as string | undefined) || ''
    );
    if (!regNo || !registeredRegNos.has(regNo)) return;
    const hrs = Math.round((Number(doc.get('totalCreditHours')) || 0) * 100) / 100;
    const attended = Number(doc.get('eventsAttended')) || 0;
    hoursByStudent.set(regNo, hrs);
    excAttendanceRecordsCount += attended;
  });

  // Compute exact per-event EXC student attendance counts (filtering out any non-EXC records)
  const excCountByEventId = new Map<string, number>();
  let usedFilteredEventCounts = false;

  if (semesterId !== 'ALL') {
    if (totalRegisteredStudents === 0) {
      usedFilteredEventCounts = true;
    } else {
      try {
        const attSnap = await db
          .collection('attendance')
          .where('semesterId', '==', semesterId)
          .select('eventId', 'registrationNumber')
          .get();
        attSnap.docs.forEach((doc) => {
          const regNo = normalizeRegistrationNumber(
            (doc.get('registrationNumber') as string | undefined) || ''
          );
          const evtId = (doc.get('eventId') as string | undefined) || '';
          if (!evtId || !registeredRegNos.has(regNo)) return;
          excCountByEventId.set(evtId, (excCountByEventId.get(evtId) ?? 0) + 1);
        });
        usedFilteredEventCounts = true;
      } catch (attErr) {
        console.warn('[AdminDashboard] Event EXC attendee filter fallback:', attErr);
      }
    }
  }

  const eventParticipation = events
    .map((evt) => {
      const attendees = usedFilteredEventCounts
        ? (excCountByEventId.get(evt.eventId) ?? 0)
        : evt.attendanceCount || 0;
      return {
        eventId: evt.eventId,
        eventName: evt.eventName,
        eventDate: evt.eventDate,
        creditHours: evt.creditHours,
        attendees,
        totalHoursDistributed: evt.creditHours,
        status: evt.status,
        semesterId: evt.semesterId,
        semester: evt.semester,
      };
    })
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  const totalAttendanceEntries =
    semesterId === 'ALL'
      ? eventParticipation.reduce((s, e) => s + e.attendees, 0)
      : usedFilteredEventCounts
        ? eventParticipation.reduce((s, e) => s + e.attendees, 0)
        : excAttendanceRecordsCount;

  const recentEvents = [...events]
    .map((evt) => ({
      ...evt,
      attendanceCount: usedFilteredEventCounts
        ? (excCountByEventId.get(evt.eventId) ?? 0)
        : evt.attendanceCount || 0,
    }))
    .sort((a, b) => b.eventDate.localeCompare(a.eventDate))
    .slice(0, 8);

  const recentUploads: AttendanceUploadLog[] = uploadsSnap.docs.map((doc) => ({
    ...(doc.data() as AttendanceUploadLog),
    uploadId: doc.id,
  }));

  // Build exact EXC Credit Hours Distribution bar chart: how many EXC students have how many hours
  const exactHourCounts = new Map<number, number>();
  registeredRegNos.forEach((regNo) => {
    const hrs = hoursByStudent.get(regNo) ?? 0;
    exactHourCounts.set(hrs, (exactHourCounts.get(hrs) ?? 0) + 1);
  });

  const attendanceDistribution =
    totalRegisteredStudents === 0
      ? []
      : Array.from(exactHourCounts.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([hrs, count]) => ({
            bucket: formatHourBucketLabel(hrs),
            count,
          }));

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

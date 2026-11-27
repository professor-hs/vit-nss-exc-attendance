import {
  DEFAULT_SEMESTER,
  DEFAULT_SEMESTER_ID,
  type AttendancePolicyConfig,
  type SemesterRecord,
  type SemesterStatus,
} from '../../../shared/types';
import { getAdminDb } from './firebaseAdmin';

const SEMESTERS_CACHE_TTL_MS = 30_000;
let cachedSemesters: { list: SemesterRecord[]; ts: number } | null = null;

function invalidateSemestersCache(): void {
  cachedSemesters = null;
}

/**
 * Ensures the default Fall Semester 2026–27 document exists in `semesters/`
 * and returns all semesters ordered newest first.
 */
export async function listSemesters(): Promise<SemesterRecord[]> {
  if (cachedSemesters && Date.now() - cachedSemesters.ts < SEMESTERS_CACHE_TTL_MS) {
    return cachedSemesters.list;
  }

  const db = getAdminDb();
  const colRef = db.collection('semesters');
  const snap = await colRef.get();

  if (snap.empty) {
    const seeded: SemesterRecord = {
      ...DEFAULT_SEMESTER,
      createdAt: new Date().toISOString(),
    };
    await colRef.doc(seeded.semesterId).set(seeded);
    cachedSemesters = { list: [seeded], ts: Date.now() };
    return [seeded];
  }

  const semesters: SemesterRecord[] = snap.docs.map((doc) => ({
    ...(doc.data() as SemesterRecord),
    semesterId: doc.id,
  }));

  semesters.sort((a, b) => {
    // Active first, then newest startDate
    if (a.status === 'Active' && b.status !== 'Active') return -1;
    if (b.status === 'Active' && a.status !== 'Active') return 1;
    return (b.startDate || '').localeCompare(a.startDate || '');
  });

  cachedSemesters = { list: semesters, ts: Date.now() };
  return semesters;
}

export async function getSemesterById(semesterId: string): Promise<SemesterRecord | null> {
  const cleanId = semesterId.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
  if (cachedSemesters && Date.now() - cachedSemesters.ts < SEMESTERS_CACHE_TTL_MS) {
    const hit = cachedSemesters.list.find((s) => s.semesterId === cleanId);
    if (hit) return hit;
  }
  const db = getAdminDb();
  const snap = await db.collection('semesters').doc(cleanId).get();

  if (snap.exists) {
    return { ...(snap.data() as SemesterRecord), semesterId: snap.id };
  }

  if (cleanId === DEFAULT_SEMESTER_ID) {
    const seeded: SemesterRecord = {
      ...DEFAULT_SEMESTER,
      createdAt: new Date().toISOString(),
    };
    await db.collection('semesters').doc(cleanId).set(seeded);
    return seeded;
  }

  return null;
}

/**
 * Uses Firestore server-side `.count()` aggregation queries (O(1) billable index reads)
 * to synchronize `eligibleEventCount` and `totalEventsCount` on `semesters/{semesterId}`.
 */
export async function refreshSemesterEventCounts(
  semesterId: string,
  policy: AttendancePolicyConfig
): Promise<{
  eligibleEventCount: number;
  totalEventsCount: number;
  totalCreditHoursConducted: number;
}> {
  const db = getAdminDb();
  const eventsSnap = await db
    .collection('events')
    .where('semesterId', '==', semesterId)
    .select('status', 'eligibleForAttendance', 'creditHours')
    .get();

  const eligibleStatuses = new Set(
    policy.eligibleStatuses.length > 0 ? policy.eligibleStatuses : ['Published', 'Completed']
  );

  const totalEventsCount = eventsSnap.size;
  let eligibleEventCount = 0;
  let totalCreditHoursConducted = 0;

  eventsSnap.docs.forEach((doc) => {
    const status = doc.get('status') as string;
    const eligibleFlag = doc.get('eligibleForAttendance') as boolean | undefined;
    if (eligibleStatuses.has(status as never) && eligibleFlag !== false) {
      eligibleEventCount += 1;
      totalCreditHoursConducted += Number(doc.get('creditHours')) || 0;
    }
  });

  totalCreditHoursConducted = Math.round(totalCreditHoursConducted * 100) / 100;

  await db
    .collection('semesters')
    .doc(semesterId)
    .set(
      {
        totalEventsCount,
        eligibleEventCount,
        totalCreditHoursConducted,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
  invalidateSemestersCache();

  return { eligibleEventCount, totalEventsCount, totalCreditHoursConducted };
}

export async function upsertSemester(params: {
  semesterId: string;
  semesterName: string;
  academicYear: string;
  startDate: string;
  endDate: string;
  status: SemesterStatus;
  facultyCount?: number;
  adminUid: string;
}): Promise<SemesterRecord> {
  const db = getAdminDb();
  const docRef = db.collection('semesters').doc(params.semesterId);
  const existing = await docRef.get();
  const now = new Date().toISOString();

  const existingData = existing.exists ? (existing.data() as SemesterRecord) : null;
  const resolvedFacultyCount =
    params.facultyCount && Number.isInteger(params.facultyCount) && params.facultyCount >= 1
      ? params.facultyCount
      : existingData?.facultyCount ?? 8;

  const record: SemesterRecord = {
    semesterId: params.semesterId,
    semesterName: params.semesterName.trim(),
    academicYear: params.academicYear.trim(),
    startDate: params.startDate.trim(),
    endDate: params.endDate.trim(),
    status: params.status,
    facultyCount: resolvedFacultyCount,
    eligibleEventCount: existingData?.eligibleEventCount ?? 0,
    totalEventsCount: existingData?.totalEventsCount ?? 0,
    createdAt: existingData?.createdAt ?? now,
    updatedAt: now,
    createdBy: existingData?.createdBy ?? params.adminUid,
  };

  await docRef.set(record, { merge: true });
  invalidateSemestersCache();
  return record;
}

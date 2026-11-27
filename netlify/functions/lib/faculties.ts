import { DEFAULT_FACULTIES, type FacultyRecord } from '../../../shared/types';
import { chunkArray } from '../../../shared/validation';
import { getAdminDb } from './firebaseAdmin';

const SAFE_BATCH_WRITE_LIMIT = 400;

/**
 * Generates a normalized document ID for a faculty record (e.g. `faculty_1` or slug).
 */
export function buildFacultyId(input: string, slotNumber?: number): string {
  const trimmed = input.trim().toLowerCase();
  if (/^faculty_[a-z0-9_]+$/.test(trimmed)) {
    return trimmed;
  }
  if (slotNumber && Number.isInteger(slotNumber) && slotNumber >= 1) {
    return `faculty_${slotNumber}`;
  }
  const slug = trimmed
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return slug ? `faculty_${slug}` : `faculty_${Date.now()}`;
}

/**
 * Ensures the 8 default NSS Faculty slots exist in Firestore on first access.
 */
export async function ensureDefaultFaculties(): Promise<FacultyRecord[]> {
  const db = getAdminDb();
  const snap = await db.collection('faculties').orderBy('slotNumber', 'asc').get();

  if (!snap.empty) {
    return snap.docs.map((doc) => ({
      ...(doc.data() as FacultyRecord),
      facultyId: doc.id,
    }));
  }

  const now = new Date().toISOString();
  const batch = db.batch();
  const seeded: FacultyRecord[] = DEFAULT_FACULTIES.map((fac) => ({
    ...fac,
    createdAt: now,
    updatedAt: now,
  }));

  for (const fac of seeded) {
    batch.set(db.collection('faculties').doc(fac.facultyId), fac);
  }
  await batch.commit();

  return seeded;
}

/**
 * Lists all faculties ordered by slotNumber with live O(1) `.count()` student counts per faculty.
 */
export async function listFacultiesWithCounts(): Promise<FacultyRecord[]> {
  const db = getAdminDb();
  const faculties = await ensureDefaultFaculties();

  const counts = await Promise.all(
    faculties.map(async (fac) => {
      const countSnap = await db
        .collection('studentRoster')
        .where('facultyId', '==', fac.facultyId)
        .count()
        .get();
      return countSnap.data().count;
    })
  );

  return faculties.map((fac, idx) => ({
    ...fac,
    studentCount: counts[idx] ?? 0,
  }));
}

/**
 * Returns a Map<facultyId, FacultyRecord> and lookup by lowercased facultyName.
 */
export async function getFacultyLookup(): Promise<{
  byId: Map<string, FacultyRecord>;
  byNameLower: Map<string, FacultyRecord>;
  all: FacultyRecord[];
}> {
  const all = await ensureDefaultFaculties();
  const byId = new Map<string, FacultyRecord>();
  const byNameLower = new Map<string, FacultyRecord>();

  for (const fac of all) {
    byId.set(fac.facultyId, fac);
    byNameLower.set(fac.facultyName.trim().toLowerCase(), fac);
    if (fac.unitName) {
      byNameLower.set(fac.unitName.trim().toLowerCase(), fac);
    }
    byNameLower.set(`faculty ${fac.slotNumber}`, fac);
    byNameLower.set(String(fac.slotNumber), fac);
  }

  return { byId, byNameLower, all };
}

/**
 * Fetches a single faculty record by ID.
 */
export async function getFacultyById(facultyId: string): Promise<FacultyRecord | null> {
  if (!facultyId) return null;
  const db = getAdminDb();
  const snap = await db.collection('faculties').doc(facultyId).get();
  if (!snap.exists) return null;
  return {
    ...(snap.data() as FacultyRecord),
    facultyId: snap.id,
  };
}

/**
 * Propagates a renamed faculty's display name across all assigned `studentRoster`,
 * `studentSummaries`, and linked `users` documents in safe 400-doc batches so every
 * student immediately sees the updated Faculty Name during their attendance display.
 */
export async function syncFacultyNameToStudents(params: {
  facultyId: string;
  facultyName: string;
}): Promise<number> {
  const db = getAdminDb();
  const now = new Date().toISOString();

  const [rosterSnap, summariesSnap] = await Promise.all([
    db.collection('studentRoster').where('facultyId', '==', params.facultyId).get(),
    db.collection('studentSummaries').where('facultyId', '==', params.facultyId).get(),
  ]);

  const linkedUids: string[] = [];
  rosterSnap.docs.forEach((doc) => {
    const uid = doc.get('linkedUid') as string | null | undefined;
    if (uid) linkedUids.push(uid);
  });

  // Update studentRoster docs
  for (const chunk of chunkArray(rosterSnap.docs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.update(doc.ref, {
        facultyName: params.facultyName,
        updatedAt: now,
      });
    });
    await batch.commit();
  }

  // Update studentSummaries docs
  for (const chunk of chunkArray(summariesSnap.docs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.update(doc.ref, {
        facultyName: params.facultyName,
        lastUpdated: now,
      });
    });
    await batch.commit();
  }

  // Update linked users docs
  for (const chunk of chunkArray(linkedUids, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((uid) => {
      batch.set(
        db.collection('users').doc(uid),
        {
          facultyId: params.facultyId,
          facultyName: params.facultyName,
          updatedAt: now,
        },
        { merge: true }
      );
    });
    await batch.commit();
  }

  return rosterSnap.size;
}

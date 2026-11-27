import {
  DEFAULT_FACULTIES,
  DEFAULT_SEMESTER_ID,
  type FacultyRecord,
} from '../../../shared/types';
import { chunkArray } from '../../../shared/validation';
import { getAdminDb } from './firebaseAdmin';

const SAFE_BATCH_WRITE_LIMIT = 400;

/**
 * Generates a normalized document ID for a faculty record.
 * - Preserves `faculty_1..faculty_N` for the original Fall Semester (`fall_2026_27`)
 *   so all existing Fall student assignments stay 100% intact.
 * - Namespaces new semesters cleanly as `{semesterId}_faculty_{slot}`.
 */
export function buildFacultyId(
  input: string,
  slotNumber?: number,
  semesterId: string = DEFAULT_SEMESTER_ID
): string {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const trimmed = input.trim().toLowerCase();

  if (
    /^faculty_[a-z0-9_]+$/.test(trimmed) ||
    (cleanSem !== DEFAULT_SEMESTER_ID && trimmed.startsWith(`${cleanSem}_faculty_`))
  ) {
    return trimmed;
  }

  if (slotNumber && Number.isInteger(slotNumber) && slotNumber >= 1) {
    return cleanSem === DEFAULT_SEMESTER_ID
      ? `faculty_${slotNumber}`
      : `${cleanSem}_faculty_${slotNumber}`;
  }

  const slug = trimmed
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 36);
  const base = slug ? `faculty_${slug}` : `faculty_${Date.now()}`;
  return cleanSem === DEFAULT_SEMESTER_ID ? base : `${cleanSem}_${base}`;
}

/**
 * Fetches all faculty records belonging to a specific semester.
 * Legacy faculty documents without `semesterId` automatically belong to `fall_2026_27`
 * (and are seamlessly tagged without touching any existing names or student assignments).
 */
export async function ensureFacultiesForSemester(
  semesterId: string = DEFAULT_SEMESTER_ID,
  desiredCount?: number
): Promise<FacultyRecord[]> {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const db = getAdminDb();
  const snap = await db.collection('faculties').get();

  const matching: FacultyRecord[] = [];
  const legacyFallIdsToTag: string[] = [];

  snap.docs.forEach((doc) => {
    const data = doc.data() as FacultyRecord;
    const docSem = (data.semesterId || '').trim().toLowerCase();

    if (cleanSem === DEFAULT_SEMESTER_ID) {
      if (!docSem || docSem === DEFAULT_SEMESTER_ID) {
        matching.push({
          ...data,
          facultyId: doc.id,
          semesterId: DEFAULT_SEMESTER_ID,
        });
        if (!docSem) legacyFallIdsToTag.push(doc.id);
      }
    } else if (docSem === cleanSem) {
      matching.push({
        ...data,
        facultyId: doc.id,
        semesterId: cleanSem,
      });
    }
  });

  // Non-destructively backfill semesterId on legacy Fall Semester faculty docs
  if (legacyFallIdsToTag.length > 0) {
    const tagBatch = db.batch();
    legacyFallIdsToTag.forEach((id) => {
      tagBatch.set(
        db.collection('faculties').doc(id),
        { semesterId: DEFAULT_SEMESTER_ID },
        { merge: true }
      );
    });
    await tagBatch.commit();
  }

  // If brand-new Fall Semester has 0 faculties at all, seed default 8 slots
  if (matching.length === 0 && cleanSem === DEFAULT_SEMESTER_ID) {
    const countToCreate = desiredCount && desiredCount >= 1 ? desiredCount : DEFAULT_FACULTIES.length;
    const now = new Date().toISOString();
    const batch = db.batch();
    for (let slot = 1; slot <= countToCreate; slot += 1) {
      const fac: FacultyRecord = {
        facultyId: `faculty_${slot}`,
        semesterId: DEFAULT_SEMESTER_ID,
        slotNumber: slot,
        facultyName: `Faculty ${slot}`,
        position: '',
        unitName: '',
        email: '',
        department: '',
        studentCount: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(db.collection('faculties').doc(fac.facultyId), fac);
      matching.push(fac);
    }
    await batch.commit();
  } else if (desiredCount && desiredCount > matching.length) {
    // Provision additional slots up to desiredCount without removing/renaming existing faculties
    const existingSlots = new Set(matching.map((f) => f.slotNumber));
    const now = new Date().toISOString();
    const batch = db.batch();
    let createdAny = false;

    for (let slot = 1; slot <= desiredCount; slot += 1) {
      if (existingSlots.has(slot)) continue;
      const facultyId = buildFacultyId(`Faculty ${slot}`, slot, cleanSem);
      const fac: FacultyRecord = {
        facultyId,
        semesterId: cleanSem,
        slotNumber: slot,
        facultyName: `Faculty ${slot}`,
        position: '',
        unitName: '',
        email: '',
        department: '',
        studentCount: 0,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      batch.set(db.collection('faculties').doc(facultyId), fac);
      matching.push(fac);
      createdAny = true;
    }

    if (createdAny) {
      await batch.commit();
    }
  }

  matching.sort((a, b) => (a.slotNumber ?? 999) - (b.slotNumber ?? 999));
  return matching;
}

/**
 * Backward-compatible helper for default Fall Semester.
 */
export async function ensureDefaultFaculties(): Promise<FacultyRecord[]> {
  return ensureFacultiesForSemester(DEFAULT_SEMESTER_ID);
}

/**
 * Lists all faculties for a semester ordered by slotNumber with live O(1) `.count()` student counts.
 */
export async function listFacultiesWithCounts(
  semesterId: string = DEFAULT_SEMESTER_ID
): Promise<FacultyRecord[]> {
  const cleanSem = (semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const db = getAdminDb();

  // Check semester's configured facultyCount if any
  const semSnap = await db.collection('semesters').doc(cleanSem).get();
  const configuredCount = semSnap.exists
    ? Number(semSnap.get('facultyCount') ?? 0) || undefined
    : undefined;

  const faculties = await ensureFacultiesForSemester(cleanSem, configuredCount);

  if (cleanSem === DEFAULT_SEMESTER_ID) {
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

  // Non-Fall Semesters: count strictly EXC students officially enrolled in this semester's roster
  const [byArraySnap, byDirectSnap] = await Promise.all([
    db
      .collection('studentRoster')
      .where('semesterIds', 'array-contains', cleanSem)
      .select('isActive', 'semesterId', 'facultyId', 'semesterFaculties')
      .get(),
    db
      .collection('studentRoster')
      .where('semesterId', '==', cleanSem)
      .select('isActive', 'semesterId', 'facultyId', 'semesterFaculties')
      .get(),
  ]);

  const seenRegNos = new Set<string>();
  const countByFacultyId = new Map<string, number>();

  for (const doc of [...byArraySnap.docs, ...byDirectSnap.docs]) {
    if (seenRegNos.has(doc.id)) continue;
    if (doc.get('isActive') === false) continue;
    seenRegNos.add(doc.id);

    const semFacs = doc.get('semesterFaculties') as
      | Record<string, { facultyId?: string; facultyName?: string }>
      | undefined;
    const assignedFacId =
      semFacs?.[cleanSem]?.facultyId ||
      (doc.get('semesterId') === cleanSem ? (doc.get('facultyId') as string | undefined) : '') ||
      '';
    if (assignedFacId) {
      countByFacultyId.set(assignedFacId, (countByFacultyId.get(assignedFacId) ?? 0) + 1);
    }
  }

  return faculties.map((fac) => ({
    ...fac,
    studentCount: countByFacultyId.get(fac.facultyId) ?? 0,
  }));
}

/**
 * Returns lookup maps for a semester's faculties (or all faculties if semesterId is omitted).
 */
export async function getFacultyLookup(semesterId?: string): Promise<{
  byId: Map<string, FacultyRecord>;
  byNameLower: Map<string, FacultyRecord>;
  all: FacultyRecord[];
}> {
  const all = await ensureFacultiesForSemester(semesterId || DEFAULT_SEMESTER_ID);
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
 * Counts how many faculties currently exist for every semester (single fast read).
 */
export async function getFacultyCountsBySemester(): Promise<Map<string, number>> {
  const db = getAdminDb();
  const snap = await db.collection('faculties').select('semesterId').get();
  const counts = new Map<string, number>();

  snap.docs.forEach((doc) => {
    const semId = ((doc.get('semesterId') as string | undefined) || DEFAULT_SEMESTER_ID)
      .trim()
      .toLowerCase();
    counts.set(semId, (counts.get(semId) ?? 0) + 1);
  });

  return counts;
}

/**
 * Fetches a single faculty record by ID.
 */
export async function getFacultyById(facultyId: string): Promise<FacultyRecord | null> {
  if (!facultyId) return null;
  const db = getAdminDb();
  const snap = await db.collection('faculties').doc(facultyId).get();
  if (!snap.exists) return null;
  const data = snap.data() as FacultyRecord;
  return {
    ...data,
    facultyId: snap.id,
    semesterId: data.semesterId || DEFAULT_SEMESTER_ID,
  };
}

/**
 * Propagates a renamed faculty's display name across assigned `studentRoster`,
 * `studentSummaries`, and linked `users` documents in safe 400-doc batches.
 */
export async function syncFacultyNameToStudents(params: {
  facultyId: string;
  facultyName: string;
  semesterId?: string;
}): Promise<number> {
  const db = getAdminDb();
  const now = new Date().toISOString();
  const semId = (params.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();

  const [rosterSnap, summariesSnap] = await Promise.all([
    db.collection('studentRoster').where('facultyId', '==', params.facultyId).get(),
    db.collection('studentSummaries').where('facultyId', '==', params.facultyId).get(),
  ]);

  const linkedUids: string[] = [];
  rosterSnap.docs.forEach((doc) => {
    const uid = doc.get('linkedUid') as string | null | undefined;
    if (uid) linkedUids.push(uid);
  });

  for (const chunk of chunkArray(rosterSnap.docs, SAFE_BATCH_WRITE_LIMIT)) {
    const batch = db.batch();
    chunk.forEach((doc) => {
      batch.set(
        doc.ref,
        {
          facultyName: params.facultyName,
          semesterFaculties: {
            [semId]: {
              facultyId: params.facultyId,
              facultyName: params.facultyName,
            },
          },
          updatedAt: now,
        },
        { merge: true }
      );
    });
    await batch.commit();
  }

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

  return Math.max(rosterSnap.size, summariesSnap.size);
}

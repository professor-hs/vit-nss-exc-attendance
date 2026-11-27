import type { Handler } from '@netlify/functions';
import { DEFAULT_SEMESTER_ID, type FacultyRecord } from '../../shared/types';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import {
  buildFacultyId,
  ensureFacultiesForSemester,
  listFacultiesWithCounts,
  syncFacultyNameToStudents,
} from './lib/faculties';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';

interface SaveFacultyRequest {
  semesterId?: string;
  facultyId?: string;
  slotNumber?: number;
  facultyName?: string;
  position?: string;
  unitName?: string;
  email?: string;
  department?: string;
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET', 'POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === 'GET' ? 'view_students' : 'import_roster',
    });

    if (event.httpMethod === 'GET') {
      const semesterId =
        event.queryStringParameters?.semesterId?.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
      const faculties = await listFacultiesWithCounts(semesterId);
      return jsonResponse(200, { faculties, semesterId });
    }

    const body = parseJsonBody<SaveFacultyRequest>(event);
    const semesterId = (body.semesterId ?? '').trim().toLowerCase() || DEFAULT_SEMESTER_ID;
    const facultyName = String(body.facultyName ?? '').trim();
    const position = String(body.position ?? '').trim();
    const unitName = String(body.unitName ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const department = String(body.department ?? '').trim();

    if (!facultyName || facultyName.length < 2 || facultyName.length > 120) {
      throw new HttpError(
        400,
        'Faculty name must be between 2 and 120 characters.',
        'INVALID_FACULTY_NAME'
      );
    }

    const existingList = await ensureFacultiesForSemester(semesterId);
    const db = getAdminDb();

    const maxSlot = existingList.reduce((m, f) => Math.max(m, f.slotNumber || 0), 0);
    const targetSlot =
      Number.isInteger(body.slotNumber) && Number(body.slotNumber) >= 1
        ? Number(body.slotNumber)
        : maxSlot + 1;

    const facultyId = body.facultyId
      ? body.facultyId.trim().toLowerCase()
      : buildFacultyId(facultyName, targetSlot, semesterId);

    const docRef = db.collection('faculties').doc(facultyId);
    const existingSnap = await docRef.get();
    const existingData = existingSnap.exists ? (existingSnap.data() as FacultyRecord) : null;
    const now = new Date().toISOString();

    const resolvedSemId = existingData?.semesterId || semesterId;
    const record: FacultyRecord = {
      facultyId,
      semesterId: resolvedSemId,
      slotNumber: existingData?.slotNumber ?? targetSlot,
      facultyName,
      position,
      unitName: unitName || existingData?.unitName || '',
      email,
      department,
      isActive: true,
      createdAt: existingData?.createdAt ?? now,
      updatedAt: now,
      updatedBy: authCtx.uid,
    };

    await docRef.set(record, { merge: true });

    // Keep semester's facultyCount in sync if a new faculty was added
    if (!existingData) {
      const nextCount = existingList.length + 1;
      await db
        .collection('semesters')
        .doc(resolvedSemId)
        .set({ facultyCount: nextCount, updatedAt: now }, { merge: true });
    }

    let syncedStudents = 0;
    if (existingData && existingData.facultyName !== facultyName) {
      syncedStudents = await syncFacultyNameToStudents({
        facultyId,
        facultyName,
        semesterId: resolvedSemId,
      });
    }

    await recordAuditLog({
      action: 'FACULTY_UPDATED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: resolvedSemId,
      description: existingData
        ? `Updated NSS Faculty "${existingData.facultyName}" -> "${facultyName}" (${resolvedSemId}); synced ${syncedStudents} student records.`
        : `Created NSS Faculty "${facultyName}" (${resolvedSemId}).`,
      affectedRecords: Math.max(1, syncedStudents),
    });

    const faculties = await listFacultiesWithCounts(resolvedSemId);
    return jsonResponse(200, {
      faculty: faculties.find((f) => f.facultyId === facultyId) ?? record,
      faculties,
      semesterId: resolvedSemId,
      syncedStudents,
      message: `Saved ${facultyName}${syncedStudents > 0 ? ` and updated ${syncedStudents} assigned students` : ''}.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

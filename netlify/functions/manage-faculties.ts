import type { Handler } from '@netlify/functions';
import type { FacultyRecord } from '../../shared/types';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import {
  buildFacultyId,
  ensureDefaultFaculties,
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
  facultyId?: string;
  slotNumber?: number;
  facultyName?: string;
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
      const faculties = await listFacultiesWithCounts();
      return jsonResponse(200, { faculties });
    }

    const body = parseJsonBody<SaveFacultyRequest>(event);
    const facultyName = String(body.facultyName ?? '').trim();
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

    const existingList = await ensureDefaultFaculties();
    const db = getAdminDb();

    const targetSlot =
      Number.isInteger(body.slotNumber) && Number(body.slotNumber) >= 1
        ? Number(body.slotNumber)
        : existingList.length + 1;

    const facultyId = body.facultyId
      ? body.facultyId.trim().toLowerCase()
      : buildFacultyId(facultyName, targetSlot);

    const docRef = db.collection('faculties').doc(facultyId);
    const existingSnap = await docRef.get();
    const existingData = existingSnap.exists ? (existingSnap.data() as FacultyRecord) : null;
    const now = new Date().toISOString();

    const record: FacultyRecord = {
      facultyId,
      slotNumber: existingData?.slotNumber ?? targetSlot,
      facultyName,
      unitName: unitName || existingData?.unitName || `NSS Unit ${existingData?.slotNumber ?? targetSlot}`,
      email,
      department,
      isActive: true,
      createdAt: existingData?.createdAt ?? now,
      updatedAt: now,
      updatedBy: authCtx.uid,
    };

    await docRef.set(record, { merge: true });

    let syncedStudents = 0;
    if (existingData && existingData.facultyName !== facultyName) {
      syncedStudents = await syncFacultyNameToStudents({
        facultyId,
        facultyName,
      });
    }

    await recordAuditLog({
      action: 'FACULTY_UPDATED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      description: existingData
        ? `Updated NSS Faculty "${existingData.facultyName}" -> "${facultyName}" (${record.unitName}); synced ${syncedStudents} student records.`
        : `Created NSS Faculty "${facultyName}" (${record.unitName}).`,
      affectedRecords: Math.max(1, syncedStudents),
    });

    const faculties = await listFacultiesWithCounts();
    return jsonResponse(200, {
      faculty: faculties.find((f) => f.facultyId === facultyId) ?? record,
      faculties,
      syncedStudents,
      message: `Saved ${facultyName}${syncedStudents > 0 ? ` and updated ${syncedStudents} assigned students` : ''}.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

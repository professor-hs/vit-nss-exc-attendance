import type { Handler } from '@netlify/functions';
import type { SemesterStatus } from '../../shared/types';
import {
  isValidIsoDate,
  isValidSemesterId,
  normalizeSemesterId,
  SEMESTER_STATUSES,
} from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import {
  ensureFacultiesForSemester,
  getFacultyCountsBySemester,
} from './lib/faculties';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';
import { getAttendancePolicy, saveAttendancePolicy } from './lib/policy';
import { listSemesters, upsertSemester } from './lib/semesters';
import { invalidateDashboardCache } from './lib/summaries';

interface ManageSemesterRequest {
  semesterId?: string;
  semesterName?: string;
  academicYear?: string;
  startDate?: string;
  endDate?: string;
  status?: SemesterStatus;
  facultyCount?: number | string;
  setAsActive?: boolean;
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET', 'POST']);

    if (event.httpMethod === 'GET') {
      await authenticateRequest(event);
      const [semesters, policy, facultyCounts] = await Promise.all([
        listSemesters(),
        getAttendancePolicy(),
        getFacultyCountsBySemester(),
      ]);
      const enriched = semesters.map((sem) => ({
        ...sem,
        facultyCount: Math.max(
          facultyCounts.get(sem.semesterId) ?? 0,
          sem.facultyCount ?? (sem.semesterId === 'fall_2026_27' ? 8 : 0)
        ),
      }));
      return jsonResponse(200, { semesters: enriched, activeSemesterId: policy.activeSemesterId });
    }

    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'manage_semesters',
    });
    const body = parseJsonBody<ManageSemesterRequest>(event);

    const semesterName = (body.semesterName ?? '').trim();
    const semesterId = normalizeSemesterId(body.semesterId || semesterName);
    const academicYear = (body.academicYear ?? '').trim();
    const startDate = (body.startDate ?? '').trim();
    const endDate = (body.endDate ?? '').trim();
    const status = (body.status ?? 'Active') as SemesterStatus;

    if (!semesterName || semesterName.length < 3) {
      throw new HttpError(400, 'Semester name is required (e.g., Fall Semester 2026–27).', 'VALIDATION_ERROR');
    }
    if (!isValidSemesterId(semesterId)) {
      throw new HttpError(
        400,
        'Semester ID must contain 3–40 lowercase letters, numbers, or underscores (e.g., winter_2026_27).',
        'VALIDATION_ERROR'
      );
    }
    if (!academicYear) {
      throw new HttpError(400, 'Academic year is required (e.g., 2026–27).', 'VALIDATION_ERROR');
    }
    if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || endDate < startDate) {
      throw new HttpError(
        400,
        'Valid startDate and endDate (YYYY-MM-DD, endDate >= startDate) are required.',
        'VALIDATION_ERROR'
      );
    }
    if (!SEMESTER_STATUSES.includes(status)) {
      throw new HttpError(
        400,
        `Semester status must be one of: ${SEMESTER_STATUSES.join(', ')}.`,
        'VALIDATION_ERROR'
      );
    }

    const existingList = await listSemesters();
    const existingSem = existingList.find((s) => s.semesterId === semesterId);
    const isUpdate = Boolean(existingSem);

    const rawFacultyCount =
      body.facultyCount !== undefined && body.facultyCount !== ''
        ? Number(body.facultyCount)
        : existingSem?.facultyCount ?? 8;

    if (!Number.isInteger(rawFacultyCount) || rawFacultyCount < 1 || rawFacultyCount > 50) {
      throw new HttpError(
        400,
        'Number of faculties must be a whole number between 1 and 50.',
        'VALIDATION_ERROR'
      );
    }

    const saved = await upsertSemester({
      semesterId,
      semesterName,
      academicYear,
      startDate,
      endDate,
      status,
      facultyCount: rawFacultyCount,
      adminUid: authCtx.uid,
    });

    // Provision faculty slots for this semester (preserving all existing faculty records untouched)
    const provisionedFaculties = await ensureFacultiesForSemester(
      saved.semesterId,
      rawFacultyCount
    );

    // If marked active, update activeSemesterId in settings/attendancePolicy
    // without ever deleting previous semesters or historical attendance.
    const [allSemestersRaw, facultyCounts] = await Promise.all([
      listSemesters(),
      getFacultyCountsBySemester(),
    ]);
    const allSemesters = allSemestersRaw.map((sem) => ({
      ...sem,
      facultyCount: Math.max(
        facultyCounts.get(sem.semesterId) ?? 0,
        sem.facultyCount ?? (sem.semesterId === 'fall_2026_27' ? 8 : 0)
      ),
    }));
    const currentPolicy = await getAttendancePolicy();

    if (body.setAsActive || status === 'Active') {
      await saveAttendancePolicy(
        {
          ...currentPolicy,
          activeSemesterId: saved.semesterId,
          activeSemester: saved.semesterName,
          availableSemesters: allSemesters.map((s) => s.semesterName),
        },
        authCtx.uid
      );
    } else {
      await saveAttendancePolicy(
        {
          ...currentPolicy,
          availableSemesters: allSemesters.map((s) => s.semesterName),
        },
        authCtx.uid
      );
    }

    await invalidateDashboardCache(saved.semesterId);

    await recordAuditLog({
      action: isUpdate ? 'SEMESTER_UPDATED' : 'SEMESTER_CREATED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: saved.semesterId,
      description: `${isUpdate ? 'Updated' : 'Created'} semester "${saved.semesterName}" (${saved.semesterId}, status: ${saved.status}, faculties: ${provisionedFaculties.length}).`,
      affectedRecords: 1,
    });

    return jsonResponse(isUpdate ? 200 : 201, {
      semester: { ...saved, facultyCount: provisionedFaculties.length },
      semesters: allSemesters,
      message: isUpdate
        ? `Semester "${saved.semesterName}" updated (${provisionedFaculties.length} faculties ready).`
        : `Semester "${saved.semesterName}" created with ${provisionedFaculties.length} faculties.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

import type {
  AdminAccessEntry,
  AdminDashboardData,
  AdminRole,
  AdminStudentRecord,
  AttendancePolicyConfig,
  AttendanceRecord,
  AttendanceUploadLog,
  AttendanceUploadPreview,
  AuditLogEntry,
  FacultyRecord,
  NssEvent,
  PaginatedResponse,
  RosterImportPreview,
  RosterImportResult,
  SemesterRecord,
  SemesterStatus,
  SessionResponse,
  StudentAttendanceSummary,
  StudentRosterEntry,
  UserProfile,
} from '@shared/types';
import type { EventPayloadInput } from '@shared/validation';
import { firebaseAuth } from './firebase';

const API_BASE = '/.netlify/functions';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, message: string, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const GET_CACHE_TTL_MS = 5 * 60 * 1000; // 5 min cache (cleared immediately on any write/mutation)
const responseCache = new Map<string, { data: unknown; ts: number }>();
const inFlightGets = new Map<string, Promise<unknown>>();

export function clearApiCache(): void {
  responseCache.clear();
  inFlightGets.clear();
}

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = firebaseAuth?.currentUser;
  if (!user) {
    throw new ApiError(401, 'You must be signed in to perform this action.', 'UNAUTHENTICATED');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

async function fetchJsonOnce<T>(
  url: string,
  method: string,
  headers: Record<string, string>,
  body?: unknown
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: {
      ...headers,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const message =
      typeof parsed.error === 'string'
        ? parsed.error
        : `Request failed with status ${response.status}.`;
    const code = typeof parsed.code === 'string' ? parsed.code : 'API_ERROR';
    throw new ApiError(response.status, message, code, parsed.details);
  }

  return parsed as T;
}

async function requestJson<T>(
  endpoint: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    query?: Record<string, string | number | undefined>;
  } = {}
): Promise<T> {
  const method = options.method ?? 'GET';
  const params = new URLSearchParams();
  if (options.query) {
    Object.entries(options.query).forEach(([key, value]) => {
      if (value !== undefined && value !== '') {
        params.set(key, String(value));
      }
    });
  }
  const queryString = params.toString();
  const url = `${API_BASE}/${endpoint}${queryString ? `?${queryString}` : ''}`;

  const isGet = method === 'GET';
  const uidPrefix = firebaseAuth?.currentUser?.uid ?? 'anon';
  const isRefreshForced = Boolean(options.query?.refresh);
  const skipCache =
    !isGet ||
    endpoint === 'auth-session' ||
    (endpoint === 'get-upload-status' && Boolean(options.query?.uploadId));

  // Build normalized cache key (strip `refresh` param so forced refreshes warm the normal key)
  const cacheParams = new URLSearchParams(params);
  cacheParams.delete('refresh');
  const cacheQs = cacheParams.toString();
  const cacheKey = `${uidPrefix}:${endpoint}${cacheQs ? `?${cacheQs}` : ''}`;

  if (!skipCache && !isRefreshForced) {
    const cached = responseCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < GET_CACHE_TTL_MS) {
      return cached.data as T;
    }
    const existingFlight = inFlightGets.get(cacheKey);
    if (existingFlight) {
      return existingFlight as Promise<T>;
    }
  }

  const execute = async (): Promise<T> => {
    const headers = await getAuthHeader();
    try {
      const data = await fetchJsonOnce<T>(url, method, headers, options.body);
      if (isGet) {
        if (!skipCache) {
          responseCache.set(cacheKey, { data, ts: Date.now() });
        }
      } else {
        // Any write invalidates cached GET views so subsequent loads always reflect mutations
        responseCache.clear();
      }
      return data;
    } catch (err) {
      // Auto-retry GET requests once after 500ms on transient 502/503/504 or network glitches
      const isTransient =
        isGet &&
        ((err instanceof ApiError && [502, 503, 504].includes(err.status)) ||
          !(err instanceof ApiError));
      if (isTransient) {
        await new Promise((r) => window.setTimeout(r, 500));
        const retryData = await fetchJsonOnce<T>(url, method, headers, options.body);
        if (!skipCache) {
          responseCache.set(cacheKey, { data: retryData, ts: Date.now() });
        }
        return retryData;
      }
      throw err;
    }
  };

  if (isGet && !skipCache) {
    const promise = execute().finally(() => {
      inFlightGets.delete(cacheKey);
    });
    inFlightGets.set(cacheKey, promise);
    return promise;
  }

  return execute();
}

export const api = {
  // Authentication & Session
  getSession: () => requestJson<SessionResponse>('auth-session'),

  verifyStudent: (registrationNumber: string) =>
    requestJson<{ user: UserProfile; message: string }>('verify-student', {
      method: 'POST',
      body: { registrationNumber },
    }),

  // Semesters
  listSemesters: () =>
    requestJson<{ semesters: SemesterRecord[]; activeSemesterId: string }>('manage-semesters'),

  saveSemester: (payload: {
    semesterId?: string;
    semesterName: string;
    academicYear: string;
    startDate: string;
    endDate: string;
    status: SemesterStatus;
    facultyCount?: number;
    setAsActive?: boolean;
  }) =>
    requestJson<{ semester: SemesterRecord; semesters: SemesterRecord[]; message: string }>(
      'manage-semesters',
      {
        method: 'POST',
        body: payload,
      }
    ),

  // Student Attendance & O(1) Materialized Summary
  getStudentSummary: (params?: { semesterId?: string; registrationNumber?: string }) =>
    requestJson<{
      summary: StudentAttendanceSummary;
      studentProfile?: {
        registrationNumber: string;
        studentName?: string;
        programme?: string;
        department?: string;
        academicYear?: string;
        facultyName?: string;
      };
      policy: AttendancePolicyConfig;
      semesters: SemesterRecord[];
    }>('get-student-summary', { query: params }),

  getStudentAttendance: (params?: {
    semesterId?: string;
    status?: 'ALL' | 'Present' | 'Absent';
    search?: string;
    sort?: 'asc' | 'desc';
    pageSize?: number;
    cursor?: string;
    registrationNumber?: string;
  }) =>
    requestJson<{
      registrationNumber: string;
      records: AttendanceRecord[];
      totalRecords: number;
      presentCount: number;
      absentCount: number;
      totalCreditHours: number;
      totalPossibleCreditHours?: number;
      pageSize: number;
      nextCursor: string | null;
      hasMore: boolean;
    }>('get-student-attendance', { query: params }),

  // Events
  listEvents: (params?: { status?: string; semesterId?: string }) =>
    requestJson<{ events: NssEvent[] }>('list-events', { query: params }),

  createEvent: (payload: EventPayloadInput) =>
    requestJson<{ event: NssEvent; message: string }>('create-event', {
      method: 'POST',
      body: payload,
    }),

  updateEvent: (eventId: string, payload: EventPayloadInput) =>
    requestJson<{ event: NssEvent; message: string }>('update-event', {
      method: 'POST',
      body: { eventId, ...payload },
    }),

  archiveEvent: (eventId: string, action: 'archive' | 'restore' | 'delete' = 'archive') =>
    requestJson<{
      event?: NssEvent;
      deleted?: boolean;
      removedAttendanceCount?: number;
      message: string;
    }>('archive-event', {
      method: 'POST',
      body: { eventId, action },
    }),

  getEventAttendance: (params: {
    eventId: string;
    search?: string;
    pageSize?: number;
    cursor?: string;
  }) =>
    requestJson<{
      eventId: string;
      items: Array<
        AttendanceRecord & {
          studentName?: string;
          programme?: string;
          email?: string;
          department?: string;
          facultyName?: string;
        }
      >;
      totalCount: number;
      pageSize: number;
      nextCursor: string | null;
      hasMore: boolean;
    }>('get-event-attendance', { query: params }),

  removeEventAttendance: (params: {
    eventId: string;
    registrationNumbers?: string[];
    removeAll?: boolean;
  }) =>
    requestJson<{
      eventId: string;
      semesterId: string;
      removedCount: number;
      remainingAttendanceCount: number;
      removedRegistrationNumbers: string[];
      message: string;
    }>('upload-attendance', {
      method: 'POST',
      body: { mode: 'remove', ...params },
    }),

  submitZeroAttendance: (eventId: string) =>
    requestJson<{
      uploadJob: AttendanceUploadLog;
      message: string;
    }>('upload-attendance', {
      method: 'POST',
      body: { mode: 'submit_zero', eventId },
    }),

  // High-Volume Bulk Attendance Upload (Preview, Job Init, Batch Step, Background Worker, Retry, Status)
  previewAttendanceUpload: (params: {
    eventId: string;
    registrationNumbers: string[];
    source: 'manual' | 'csv';
  }) =>
    requestJson<AttendanceUploadPreview>('upload-attendance', {
      method: 'POST',
      body: { mode: 'preview', ...params },
    }),

  initAttendanceUploadJob: (params: {
    eventId: string;
    registrationNumbers: string[];
    source: 'manual' | 'csv';
  }) =>
    requestJson<{
      uploadJob: AttendanceUploadLog;
      preview: AttendanceUploadPreview;
      message: string;
    }>('upload-attendance', {
      method: 'POST',
      body: { mode: 'init_job', ...params },
    }),

  processAttendanceBatch: (params: { uploadId: string; batchIndex: number }) =>
    requestJson<{
      batchOutcome: {
        batchIndex: number;
        status: 'completed' | 'failed';
        acceptedCount: number;
        alreadyMarkedCount: number;
        failedCount: number;
        error?: string;
      };
      uploadJob: AttendanceUploadLog;
    }>('upload-attendance', {
      method: 'POST',
      body: { mode: 'process_batch', ...params },
    }),

  retryFailedAttendanceBatches: (uploadId: string) =>
    requestJson<{
      uploadJob: AttendanceUploadLog;
      retriedCount: number;
      message: string;
    }>('upload-attendance', {
      method: 'POST',
      body: { mode: 'retry_failed', uploadId },
    }),

  getUploadStatus: (params?: string | { uploadId?: string; semesterId?: string }) => {
    const query =
      typeof params === 'string'
        ? { uploadId: params }
        : params
          ? { uploadId: params.uploadId, semesterId: params.semesterId }
          : undefined;
    return requestJson<{
      uploadJob?: AttendanceUploadLog;
      uploads?: AttendanceUploadLog[];
      failedBatchDetails?: Array<{
        batchIndex: number;
        count: number;
        attempts: number;
        lastError: string;
      }>;
    }>('get-upload-status', { query });
  },

  // Admin Dashboard (Cached & Aggregated)
  getAdminDashboard: (params?: {
    semesterId?: string;
    dateFrom?: string;
    dateTo?: string;
    refresh?: number;
  }) => requestJson<AdminDashboardData>('get-admin-dashboard', { query: params }),

  // Faculties (Semester-wise NSS Faculties)
  listFaculties: (params?: { semesterId?: string }) =>
    requestJson<{ faculties: FacultyRecord[]; semesterId?: string }>('manage-faculties', {
      query: params,
    }),

  saveFaculty: (payload: {
    semesterId?: string;
    facultyId?: string;
    slotNumber?: number;
    facultyName: string;
    position?: string;
    unitName?: string;
    email?: string;
    department?: string;
  }) =>
    requestJson<{
      faculty: FacultyRecord;
      faculties: FacultyRecord[];
      semesterId?: string;
      syncedStudents: number;
      message: string;
    }>('manage-faculties', {
      method: 'POST',
      body: payload,
    }),

  // Cursor-Paginated Admin Student Records
  getStudentRecords: (params?: {
    semesterId?: string;
    facultyId?: string;
    search?: string;
    pctFilter?: string;
    pageSize?: number;
    cursor?: string;
  }) => requestJson<PaginatedResponse<AdminStudentRecord>>('get-student-records', { query: params }),

  // Cursor-Paginated Student Roster Management (Semester-scoped)
  listRoster: (params?: {
    semesterId?: string;
    search?: string;
    facultyId?: string;
    pageSize?: number;
    cursor?: string;
  }) =>
    requestJson<{
      roster: StudentRosterEntry[];
      faculties: FacultyRecord[];
      semesterId?: string;
      totalCount: number;
      pageSize: number;
      nextCursor: string | null;
      hasMore: boolean;
      importHistory: AuditLogEntry[];
    }>('import-student-roster', { query: params }),

  previewRosterImport: (params: {
    semesterId?: string;
    facultyId?: string;
    entries: Array<{
      registrationNumber: string;
      studentName?: string;
      programme?: string;
      email?: string;
      facultyId?: string;
      facultyName?: string;
      department?: string;
      academicYear?: string;
    }>;
    allowOverwriteLinked?: boolean;
  }) =>
    requestJson<RosterImportPreview>('import-student-roster', {
      method: 'POST',
      body: { action: 'import', ...params, dryRun: true },
    }),

  commitRosterImport: (params: {
    semesterId?: string;
    facultyId?: string;
    entries: Array<{
      registrationNumber: string;
      studentName?: string;
      programme?: string;
      email?: string;
      facultyId?: string;
      facultyName?: string;
      department?: string;
      academicYear?: string;
    }>;
    allowOverwriteLinked?: boolean;
  }) =>
    requestJson<RosterImportResult>('import-student-roster', {
      method: 'POST',
      body: { action: 'import', ...params, dryRun: false },
    }),

  updateStudentFaculty: (
    registrationNumber: string,
    facultyId: string,
    semesterId?: string
  ) =>
    requestJson<{
      updated: boolean;
      registrationNumber: string;
      facultyId: string;
      facultyName: string;
      message: string;
    }>('import-student-roster', {
      method: 'POST',
      body: { action: 'update_faculty', registrationNumber, facultyId, semesterId },
    }),

  removeStudents: (params: {
    semesterId?: string;
    registrationNumber?: string;
    registrationNumbers?: string[];
    removeAttendance?: boolean;
  }) =>
    requestJson<{
      removed: boolean;
      removedCount: number;
      removedSummaries: number;
      removedAttendanceCount: number;
      unlinkedAccounts: number;
      registrationNumbers: string[];
      message: string;
    }>('import-student-roster', {
      method: 'POST',
      body: { action: 'remove', ...params },
    }),

  unlinkStudentAccount: (registrationNumber: string) =>
    requestJson<{ unlinked: boolean; registrationNumber: string; message: string }>(
      'import-student-roster',
      {
        method: 'POST',
        body: { action: 'unlink', registrationNumber },
      }
    ),

  // Admin Settings, Access Control, Summary Reconciliation & Paginated Audit Logs
  getAdminSettings: (params?: { pageSize?: number; cursor?: string }) =>
    requestJson<{
      policy: AttendancePolicyConfig;
      semesters: SemesterRecord[];
      adminAccess: AdminAccessEntry[];
      auditLogs: AuditLogEntry[];
      totalAuditLogs: number;
      nextLogsCursor: string | null;
      hasMoreLogs: boolean;
      securityInfo: {
        adminEmail: string;
        allowlistCount: number;
        authMode: string;
      };
    }>('admin-settings', { query: params }),

  saveAdminAccess: (payload: {
    email: string;
    displayName?: string;
    adminRole: AdminRole;
  }) =>
    requestJson<{
      entry: AdminAccessEntry;
      adminAccess: AdminAccessEntry[];
      message: string;
    }>('admin-settings', {
      method: 'POST',
      body: { action: 'save_access', ...payload },
    }),

  removeAdminAccess: (email: string) =>
    requestJson<{
      adminAccess: AdminAccessEntry[];
      message: string;
    }>('admin-settings', {
      method: 'POST',
      body: { action: 'remove_access', email },
    }),

  clearAllStudentLogins: () =>
    requestJson<{
      deletedAuthUsers: number;
      deletedUserDocs: number;
      clearedRosterLinks: number;
      clearedSummaries: number;
      message: string;
    }>('admin-settings', {
      method: 'POST',
      body: { action: 'clear_student_logins' },
    }),

  updateAttendancePolicy: (policy: Partial<AttendancePolicyConfig>) =>
    requestJson<{ policy: AttendancePolicyConfig; message: string }>('admin-settings', {
      method: 'POST',
      body: { action: 'update_policy', ...policy },
    }),

  recalculateSemesterSummaries: (semesterId: string) =>
    requestJson<{ eligibleEventCount: number; updatedSummaries: number; message: string }>(
      'admin-settings',
      {
        method: 'POST',
        body: { action: 'recalculate_summaries', semesterId },
      }
    ),

  // Excel (.xlsx) Export
  downloadExcelExport: async (params: {
    type: 'complete' | 'event-wise' | 'student-wise' | 'credit-summary';
    semesterId?: string;
    facultyId?: string;
    eventId?: string;
    dateFrom?: string;
    dateTo?: string;
  }): Promise<{ blob: Blob; filename: string }> => {
    const headers = await getAuthHeader();
    const query = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) query.set(k, v);
    });

    const response = await fetch(`${API_BASE}/export-attendance?${query.toString()}`, {
      method: 'GET',
      headers,
    });

    if (!response.ok) {
      let errMsg = `Excel export failed with status ${response.status}.`;
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) errMsg = data.error;
      } catch {
        // ignore JSON parse errors
      }
      throw new ApiError(response.status, errMsg, 'EXPORT_FAILED');
    }

    const disposition = response.headers.get('Content-Disposition') ?? '';
    const filenameMatch = disposition.match(/filename="([^"]+)"/);
    const filename =
      filenameMatch?.[1] ?? `nss-exc-${params.type}-${new Date().toISOString().slice(0, 10)}.xlsx`;

    const blob = await response.blob();
    return { blob, filename };
  },
};

import type { AdminRole } from './roles';

export type { AdminRole };
export type UserRole = 'student' | 'admin';

export type EventStatus = 'Draft' | 'Published' | 'Completed' | 'Archived';

export type SemesterStatus = 'Active' | 'Upcoming' | 'Completed' | 'Archived';

export type AttendanceStatus = 'Present' | 'Absent';

export type AttendancePolicyMode = 'event_count' | 'credit_hours';

export interface SemesterRecord {
  semesterId: string; // e.g. fall_2026_27
  semesterName: string; // e.g. Fall Semester 2026–27
  academicYear: string; // e.g. 2026–27
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: SemesterStatus;
  facultyCount?: number;
  eligibleEventCount: number;
  totalEventsCount: number;
  totalCreditHoursConducted?: number;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
}

export const DEFAULT_SEMESTER_ID = 'fall_2026_27';

export const DEFAULT_SEMESTER: SemesterRecord = {
  semesterId: DEFAULT_SEMESTER_ID,
  semesterName: 'Fall Semester 2026–27',
  academicYear: '2026–27',
  startDate: '2026-07-01',
  endDate: '2026-12-31',
  status: 'Active',
  facultyCount: 8,
  eligibleEventCount: 0,
  totalEventsCount: 0,
  createdAt: '2026-07-01T00:00:00.000Z',
};

export interface AttendancePolicyConfig {
  activeSemesterId: string;
  activeSemester: string; // display name of active semester
  availableSemesters: string[];
  calculationMode: AttendancePolicyMode;
  eligibleStatuses: EventStatus[];
  targetCreditHours: number;
  minimumAttendancePercent: number;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_ATTENDANCE_POLICY: AttendancePolicyConfig = {
  activeSemesterId: DEFAULT_SEMESTER_ID,
  activeSemester: DEFAULT_SEMESTER.semesterName,
  availableSemesters: [DEFAULT_SEMESTER.semesterName],
  calculationMode: 'event_count',
  eligibleStatuses: ['Published', 'Completed'],
  targetCreditHours: 60,
  minimumAttendancePercent: 75,
};

export interface FacultyRecord {
  facultyId: string; // e.g. faculty_1 (Fall) or winter_2026_27_faculty_1
  semesterId?: string; // e.g. fall_2026_27
  slotNumber: number; // 1..N
  facultyName: string; // e.g. Dr. K. Ramesh
  position?: string; // e.g. NSS Programme Officer / Associate Professor
  unitName?: string; // legacy optional field
  email?: string;
  department?: string; // School (e.g. SELECT, SCORE, SBST)
  studentCount?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_FACULTY_COUNT = 8;

export const DEFAULT_FACULTIES: FacultyRecord[] = Array.from(
  { length: DEFAULT_FACULTY_COUNT },
  (_, index) => {
    const slot = index + 1;
    return {
      facultyId: `faculty_${slot}`,
      semesterId: DEFAULT_SEMESTER_ID,
      slotNumber: slot,
      facultyName: `Faculty ${slot}`,
      unitName: `NSS Unit ${slot}`,
      email: '',
      department: '',
      studentCount: 0,
      isActive: true,
      createdAt: '2026-07-01T00:00:00.000Z',
    };
  }
);

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  photoURL?: string;
  registrationNumber: string | null;
  programme?: string;
  facultyId?: string | null;
  facultyName?: string;
  department?: string;
  academicYear?: string;
  role: UserRole;
  adminRole?: AdminRole | null;
  isVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StudentRosterEntry {
  registrationNumber: string;
  studentName?: string;
  programme?: string;
  email: string;
  semesterId?: string;
  semesterIds?: string[];
  semesterFaculties?: Record<string, { facultyId: string; facultyName: string }>;
  facultyId?: string;
  facultyName?: string;
  department?: string; // School (e.g. SCOPE, SENSE)
  academicYear?: string;
  isActive: boolean;
  linkedUid?: string | null;
  importedAt: string;
  importedBy: string;
  updatedAt?: string;
}

export interface NssEvent {
  eventId: string;
  eventName: string;
  description: string;
  eventDate: string; // YYYY-MM-DD
  startTime?: string;
  endTime?: string;
  venue: string;
  category: string;
  semesterId: string;
  semester: string; // semesterName snapshot
  creditHours: number;
  eligibleForAttendance: boolean;
  status: EventStatus;
  notes?: string;
  attendanceCount: number;
  totalHoursDistributed?: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceRecord {
  attendanceId: string; // Deterministic: {eventId}_{registrationNumber} or absent_{eventId}_{regNo}
  eventId: string;
  semesterId: string;
  eventNameSnapshot: string;
  eventDateSnapshot: string; // YYYY-MM-DD
  categorySnapshot?: string;
  semesterSnapshot: string;
  registrationNumber: string;
  creditHoursSnapshot: number;
  eventCreditHours?: number;
  attendanceStatus: AttendanceStatus;
  markedBy: string;
  uploadedAt: string;
}

/**
 * Materialized per-student, per-semester summary document stored in:
 * `studentSummaries/{semesterId}_{registrationNumber}`
 */
export interface StudentSummaryDoc {
  summaryId: string; // {semesterId}_{registrationNumber}
  registrationNumber: string;
  studentName?: string;
  programme?: string;
  email: string;
  facultyId?: string;
  facultyName?: string;
  department?: string;
  academicYear?: string;
  semesterId: string;
  semesterName: string;
  enrolledInRoster?: boolean;
  isActive: boolean;
  isVerified: boolean;
  linkedUid: string | null;
  eventsAttended: number;
  totalCreditHours: number;
  eligibleEventCount: number;
  attendancePercentage: number;
  lastUpdated: string;
}

export interface AdminAccessEntry {
  email: string;
  displayName?: string;
  adminRole: AdminRole;
  source: 'managed' | 'env';
  isActive: boolean;
  updatedAt?: string;
  updatedByEmail?: string;
}

export interface AuditLogEntry {
  logId: string;
  action:
    | 'STUDENT_VERIFIED'
    | 'STUDENT_UNLINKED'
    | 'STUDENT_ADDED'
    | 'STUDENT_REMOVED'
    | 'FACULTY_UPDATED'
    | 'SEMESTER_CREATED'
    | 'SEMESTER_UPDATED'
    | 'EVENT_CREATED'
    | 'EVENT_UPDATED'
    | 'EVENT_ARCHIVED'
    | 'EVENT_DELETED'
    | 'ATTENDANCE_UPLOADED'
    | 'ATTENDANCE_REMOVED'
    | 'ATTENDANCE_BATCH_RETRIED'
    | 'ROSTER_IMPORTED'
    | 'REPORT_EXPORTED'
    | 'POLICY_UPDATED'
    | 'SUMMARIES_RECALCULATED'
    | 'ADMIN_ACCESS_ADDED'
    | 'ADMIN_ACCESS_UPDATED'
    | 'ADMIN_ACCESS_REMOVED'
    | 'STUDENT_LOGINS_CLEARED';
  performedBy: string;
  performedByEmail?: string;
  eventId?: string | null;
  semesterId?: string | null;
  description: string;
  timestamp: string;
  affectedRecords: number;
}

export type UploadJobStatus =
  | 'queued'
  | 'processing'
  | 'completed'
  | 'completed_with_errors'
  | 'failed';

export interface AttendanceUploadLog {
  uploadId: string;
  eventId: string;
  eventName?: string;
  semesterId: string;
  uploadedBy: string;
  uploadedByEmail?: string;
  source: 'manual' | 'csv';
  totalSubmitted: number;
  totalValid: number;
  totalAccepted: number;
  totalRejected: number;
  alreadyExistingCount: number;
  invalidCount: number;
  duplicateCount: number;
  notInRosterCount: number;
  failedCount: number;
  totalBatches: number;
  completedBatches: number;
  failedBatches: number[];
  batchSize: number;
  timestamp: string;
  updatedAt?: string;
  completedAt?: string;
  uploadStatus: UploadJobStatus;
  errorMessage?: string;
}

export interface UploadBatchDoc {
  batchIndex: number;
  registrationNumbers: string[];
  status: 'pending' | 'processing' | 'completed' | 'failed';
  acceptedCount: number;
  alreadyMarkedCount: number;
  failedCount: number;
  attempts: number;
  lastError?: string;
  updatedAt: string;
}

export interface StudentAttendanceSummary {
  registrationNumber: string;
  studentName?: string;
  email: string;
  facultyId?: string;
  facultyName?: string;
  semesterId: string;
  semester: string;
  totalEventsConducted: number;
  eventsAttended: number;
  totalCreditHoursEarned: number;
  totalCreditHoursConducted: number;
  attendancePercentage: number;
  numerator: number;
  denominator: number;
  calculationMode: AttendancePolicyMode;
  policyExplanation: string;
  minimumAttendancePercent: number;
  lastUpdated?: string;
}

export interface AttendanceRejectionItem {
  registrationNumber: string;
  reason: 'INVALID_FORMAT' | 'DUPLICATE_IN_SUBMISSION' | 'NOT_IN_ROSTER' | 'ALREADY_MARKED';
  message: string;
}

export interface AttendanceUploadPreview {
  eventId: string;
  eventName: string;
  eventDate: string;
  semesterId: string;
  semesterName: string;
  creditHours: number;
  totalSubmitted: number;
  validCount: number;
  duplicateCount: number;
  invalidCount: number;
  notInRosterCount: number;
  alreadyMarkedCount: number;
  estimatedBatches: number;
  batchSize: number;
  validRegistrationNumbers: string[];
  validStudentPreview?: Array<{
    registrationNumber: string;
    studentName?: string;
    email: string;
    department?: string;
  }>;
  rejected: AttendanceRejectionItem[];
  rejectedTruncated?: boolean;
}

export interface RosterRejectionItem {
  rowNumber: number;
  registrationNumber: string;
  email: string;
  reason:
    | 'INVALID_REG_NO'
    | 'INVALID_EMAIL_DOMAIN'
    | 'DUPLICATE_REG_NO'
    | 'DUPLICATE_EMAIL'
    | 'ALREADY_LINKED_PROTECTED';
  message: string;
}

export interface RosterImportPreview {
  totalSubmitted: number;
  validCount: number;
  newCount: number;
  updateCount: number;
  protectedLinkedCount: number;
  rejectedCount: number;
  rejected: RosterRejectionItem[];
  validEntries: Array<{ registrationNumber: string; email: string; action: 'create' | 'update' }>;
}

export interface RosterImportResult extends RosterImportPreview {
  importedCount: number;
  message: string;
}

export interface AdminStudentRecord {
  registrationNumber: string;
  studentName?: string;
  programme?: string;
  email: string;
  facultyId?: string;
  facultyName?: string;
  department?: string;
  academicYear?: string;
  semesterId: string;
  isActive: boolean;
  isVerified: boolean;
  linkedUid: string | null;
  eventsAttended: number;
  totalCreditHours: number;
  attendancePercentage: number;
  eligibleEventsCount: number;
  lastUpdated?: string;
}

export interface AdminDashboardData {
  semesterId: string;
  semesterName: string;
  stats: {
    totalRegisteredStudents: number;
    verifiedStudentsCount: number;
    totalEventsConducted: number;
    totalEventsAll: number;
    totalAttendanceEntries: number;
    totalCreditHoursDistributed: number;
  };
  policy: AttendancePolicyConfig;
  semesters: SemesterRecord[];
  recentEvents: NssEvent[];
  recentUploads: AttendanceUploadLog[];
  eventParticipation: Array<{
    eventId: string;
    eventName: string;
    eventDate: string;
    creditHours: number;
    attendees: number;
    totalHoursDistributed: number;
    status: EventStatus;
    semesterId: string;
    semester: string;
  }>;
  attendanceDistribution: Array<{
    bucket: string;
    count: number;
  }>;
  cachedAt: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  totalCount: number;
  pageSize: number;
  nextCursor: string | null;
  hasMore: boolean;
}

export interface SessionResponse {
  user: UserProfile;
  policy: AttendancePolicyConfig;
  semesters: SemesterRecord[];
  isAdmin: boolean;
  adminRole: AdminRole | null;
}

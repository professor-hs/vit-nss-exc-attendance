import {
  DEFAULT_ATTENDANCE_POLICY,
  DEFAULT_SEMESTER_ID,
  type AttendancePolicyConfig,
} from '../../../shared/types';
import { getAdminDb } from './firebaseAdmin';

const POLICY_DOC_PATH = 'settings/attendancePolicy';
const POLICY_CACHE_TTL_MS = 30_000;
let cachedPolicy: { value: AttendancePolicyConfig; ts: number } | null = null;

export async function getAttendancePolicy(): Promise<AttendancePolicyConfig> {
  if (cachedPolicy && Date.now() - cachedPolicy.ts < POLICY_CACHE_TTL_MS) {
    return cachedPolicy.value;
  }
  const db = getAdminDb();
  const snap = await db.doc(POLICY_DOC_PATH).get();
  if (!snap.exists) {
    const fallback = { ...DEFAULT_ATTENDANCE_POLICY };
    cachedPolicy = { value: fallback, ts: Date.now() };
    return fallback;
  }
  const data = snap.data() as Partial<AttendancePolicyConfig>;
  const resolved: AttendancePolicyConfig = {
    activeSemesterId: data.activeSemesterId || DEFAULT_SEMESTER_ID,
    activeSemester: data.activeSemester || DEFAULT_ATTENDANCE_POLICY.activeSemester,
    availableSemesters:
      Array.isArray(data.availableSemesters) && data.availableSemesters.length > 0
        ? data.availableSemesters
        : DEFAULT_ATTENDANCE_POLICY.availableSemesters,
    calculationMode:
      data.calculationMode === 'credit_hours' ? 'credit_hours' : 'event_count',
    eligibleStatuses:
      Array.isArray(data.eligibleStatuses) && data.eligibleStatuses.length > 0
        ? data.eligibleStatuses
        : DEFAULT_ATTENDANCE_POLICY.eligibleStatuses,
    targetCreditHours:
      typeof data.targetCreditHours === 'number' && data.targetCreditHours > 0
        ? data.targetCreditHours
        : DEFAULT_ATTENDANCE_POLICY.targetCreditHours,
    minimumAttendancePercent:
      typeof data.minimumAttendancePercent === 'number' &&
      data.minimumAttendancePercent >= 0 &&
      data.minimumAttendancePercent <= 100
        ? data.minimumAttendancePercent
        : DEFAULT_ATTENDANCE_POLICY.minimumAttendancePercent,
    updatedAt: data.updatedAt,
    updatedBy: data.updatedBy,
  };
  cachedPolicy = { value: resolved, ts: Date.now() };
  return resolved;
}

export async function saveAttendancePolicy(
  policy: AttendancePolicyConfig,
  adminUid: string
): Promise<AttendancePolicyConfig> {
  const db = getAdminDb();
  const activeSemesterId = policy.activeSemesterId?.trim().toLowerCase() || DEFAULT_SEMESTER_ID;
  const activeSemester = policy.activeSemester.trim() || DEFAULT_ATTENDANCE_POLICY.activeSemester;

  const sanitized: AttendancePolicyConfig = {
    activeSemesterId,
    activeSemester,
    availableSemesters: Array.from(
      new Set([
        activeSemester,
        ...(policy.availableSemesters ?? []).map((s) => s.trim()).filter(Boolean),
      ])
    ),
    calculationMode:
      policy.calculationMode === 'credit_hours' ? 'credit_hours' : 'event_count',
    eligibleStatuses:
      policy.eligibleStatuses.length > 0
        ? policy.eligibleStatuses
        : DEFAULT_ATTENDANCE_POLICY.eligibleStatuses,
    targetCreditHours:
      Number.isFinite(policy.targetCreditHours) && policy.targetCreditHours > 0
        ? Math.round(policy.targetCreditHours * 100) / 100
        : DEFAULT_ATTENDANCE_POLICY.targetCreditHours,
    minimumAttendancePercent:
      Number.isFinite(policy.minimumAttendancePercent) &&
      policy.minimumAttendancePercent >= 0 &&
      policy.minimumAttendancePercent <= 100
        ? Math.round(policy.minimumAttendancePercent)
        : DEFAULT_ATTENDANCE_POLICY.minimumAttendancePercent,
    updatedAt: new Date().toISOString(),
    updatedBy: adminUid,
  };

  await db.doc(POLICY_DOC_PATH).set(sanitized, { merge: true });
  cachedPolicy = { value: sanitized, ts: Date.now() };
  return sanitized;
}

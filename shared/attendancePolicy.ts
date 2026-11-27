import {
  DEFAULT_ATTENDANCE_POLICY,
  type AttendancePolicyConfig,
  type AttendanceRecord,
  type NssEvent,
} from './types';

export interface AttendanceCalculationResult {
  totalEventsConducted: number;
  eventsAttended: number;
  totalCreditHoursEarned: number;
  attendancePercentage: number;
  numerator: number;
  denominator: number;
  policyExplanation: string;
}

/**
 * Computes percentage & policy explanation directly from aggregated counters.
 * Used for O(1) summary calculations (studentSummaries & dashboard stats)
 * so we never have to scan full attendance collections.
 */
export function computePercentageFromCounters(params: {
  eventsAttended: number;
  eligibleEventCount: number;
  totalCreditHours: number;
  policy?: AttendancePolicyConfig;
}): {
  attendancePercentage: number;
  numerator: number;
  denominator: number;
  policyExplanation: string;
} {
  const policy = params.policy ?? DEFAULT_ATTENDANCE_POLICY;
  const totalHours = Math.round((Number(params.totalCreditHours) || 0) * 100) / 100;
  const attended = Math.max(0, Number(params.eventsAttended) || 0);
  const eligible = Math.max(0, Number(params.eligibleEventCount) || 0);

  if (policy.calculationMode === 'credit_hours') {
    const target = policy.targetCreditHours > 0 ? policy.targetCreditHours : 60;
    const rawPct = (totalHours / target) * 100;
    const attendancePercentage = Math.min(100, Math.round(rawPct * 10) / 10);
    return {
      attendancePercentage,
      numerator: totalHours,
      denominator: target,
      policyExplanation: `${totalHours} of ${target} target EXC credit hours earned.`,
    };
  }

  if (eligible === 0) {
    return {
      attendancePercentage: 0,
      numerator: 0,
      denominator: 0,
      policyExplanation:
        'No published eligible NSS events have been recorded yet for this semester.',
    };
  }

  const numerator = Math.min(attended, eligible);
  const rawPct = (numerator / eligible) * 100;
  const attendancePercentage = Math.round(rawPct * 10) / 10;

  return {
    attendancePercentage,
    numerator,
    denominator: eligible,
    policyExplanation: `${numerator} of ${eligible} published eligible events attended.`,
  };
}

/**
 * Filters events that are eligible for attendance percentage calculation
 * based on the active NSS attendance policy (default: Published and Completed events).
 */
export function getEligibleEvents(
  events: NssEvent[],
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY,
  semesterFilter?: string
): NssEvent[] {
  const eligibleStatuses = new Set(policy.eligibleStatuses);
  return events.filter((evt) => {
    const matchesStatus = eligibleStatuses.has(evt.status);
    const isEligibleFlag = evt.eligibleForAttendance !== false;
    const matchesSemester =
      !semesterFilter ||
      semesterFilter === 'ALL' ||
      evt.semesterId === semesterFilter ||
      evt.semester === semesterFilter;
    return matchesStatus && isEligibleFlag && matchesSemester;
  });
}

/**
 * Modular attendance percentage calculation engine from raw records (used when
 * materializing or reconciling a student's summary document).
 */
export function calculateAttendanceMetrics(
  studentAttendance: AttendanceRecord[],
  allEvents: NssEvent[],
  policy: AttendancePolicyConfig = DEFAULT_ATTENDANCE_POLICY,
  semesterFilter?: string
): AttendanceCalculationResult {
  const eligibleEvents = getEligibleEvents(allEvents, policy, semesterFilter);
  const eligibleEventIds = new Set(eligibleEvents.map((e) => e.eventId));

  const filteredAttendance = studentAttendance.filter((record) => {
    if (record.attendanceStatus !== 'Present') return false;
    if (semesterFilter && semesterFilter !== 'ALL') {
      const matchesId = record.semesterId === semesterFilter;
      const matchesName = record.semesterSnapshot === semesterFilter;
      if (!matchesId && !matchesName) return false;
    }
    return true;
  });

  const totalCreditHoursEarned =
    Math.round(
      filteredAttendance.reduce((sum, rec) => sum + (Number(rec.creditHoursSnapshot) || 0), 0) *
        100
    ) / 100;

  const eligibleAttendedCount = filteredAttendance.filter(
    (rec) => eligibleEventIds.size === 0 || eligibleEventIds.has(rec.eventId)
  ).length;

  const totalEventsConducted = eligibleEvents.length;
  const eventsAttended = filteredAttendance.length;

  const computed = computePercentageFromCounters({
    eventsAttended: policy.calculationMode === 'event_count' ? eligibleAttendedCount : eventsAttended,
    eligibleEventCount: totalEventsConducted,
    totalCreditHours: totalCreditHoursEarned,
    policy,
  });

  return {
    totalEventsConducted,
    eventsAttended,
    totalCreditHoursEarned,
    ...computed,
  };
}

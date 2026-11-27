import { describe, expect, it } from 'vitest';
import {
  calculateAttendanceMetrics,
  computePercentageFromCounters,
  getEligibleEvents,
} from '../shared/attendancePolicy';
import {
  DEFAULT_ATTENDANCE_POLICY,
  type AttendanceRecord,
  type NssEvent,
} from '../shared/types';

const sampleEvents: NssEvent[] = [
  {
    eventId: 'e1',
    eventName: 'Blood Donation Camp',
    description: '',
    eventDate: '2026-12-14',
    venue: 'Anna Auditorium',
    category: 'Blood Donation',
    semesterId: 'fall_2026_27',
    semester: 'Fall Semester 2026–27',
    creditHours: 3,
    eligibleForAttendance: true,
    status: 'Completed',
    attendanceCount: 150,
    createdBy: 'admin1',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    eventId: 'e2',
    eventName: 'NSS Awareness Rally',
    description: '',
    eventDate: '2026-12-18',
    venue: 'Main Gate',
    category: 'Awareness Rally',
    semesterId: 'fall_2026_27',
    semester: 'Fall Semester 2026–27',
    creditHours: 2,
    eligibleForAttendance: true,
    status: 'Published',
    attendanceCount: 120,
    createdBy: 'admin1',
    createdAt: '2026-12-02T00:00:00Z',
    updatedAt: '2026-12-02T00:00:00Z',
  },
  {
    eventId: 'e3',
    eventName: 'Draft Event (Excluded)',
    description: '',
    eventDate: '2026-12-20',
    venue: 'Campus',
    category: 'Other',
    semesterId: 'fall_2026_27',
    semester: 'Fall Semester 2026–27',
    creditHours: 4,
    eligibleForAttendance: true,
    status: 'Draft',
    attendanceCount: 0,
    createdBy: 'admin1',
    createdAt: '2026-12-03T00:00:00Z',
    updatedAt: '2026-12-03T00:00:00Z',
  },
  {
    eventId: 'e4',
    eventName: 'Archived Event (Excluded)',
    description: '',
    eventDate: '2026-12-22',
    venue: 'Campus',
    category: 'Other',
    semesterId: 'fall_2026_27',
    semester: 'Fall Semester 2026–27',
    creditHours: 2,
    eligibleForAttendance: true,
    status: 'Archived',
    attendanceCount: 40,
    createdBy: 'admin1',
    createdAt: '2026-12-04T00:00:00Z',
    updatedAt: '2026-12-04T00:00:00Z',
  },
  {
    eventId: 'e5',
    eventName: 'Winter Semester Event (Different Semester)',
    description: '',
    eventDate: '2027-02-10',
    venue: 'Campus',
    category: 'Community Service',
    semesterId: 'winter_2026_27',
    semester: 'Winter Semester 2026–27',
    creditHours: 3,
    eligibleForAttendance: true,
    status: 'Published',
    attendanceCount: 90,
    createdBy: 'admin1',
    createdAt: '2027-02-01T00:00:00Z',
    updatedAt: '2027-02-01T00:00:00Z',
  },
  {
    eventId: 'e6',
    eventName: 'Optional Bonus Orientation (Non-Eligible)',
    description: '',
    eventDate: '2026-12-19',
    venue: 'Online',
    category: 'Other',
    semesterId: 'fall_2026_27',
    semester: 'Fall Semester 2026–27',
    creditHours: 1,
    eligibleForAttendance: false,
    status: 'Published',
    attendanceCount: 200,
    createdBy: 'admin1',
    createdAt: '2026-12-05T00:00:00Z',
    updatedAt: '2026-12-05T00:00:00Z',
  },
];

const sampleAttendance: AttendanceRecord[] = [
  {
    attendanceId: 'e1_23MID0283',
    eventId: 'e1',
    semesterId: 'fall_2026_27',
    eventNameSnapshot: 'Blood Donation Camp',
    eventDateSnapshot: '2026-12-14',
    semesterSnapshot: 'Fall Semester 2026–27',
    registrationNumber: '23MID0283',
    creditHoursSnapshot: 3,
    attendanceStatus: 'Present',
    markedBy: 'admin1',
    uploadedAt: '2026-12-15T00:00:00Z',
  },
];

describe('Modular Attendance Policy Calculation & Multi-Semester Isolation', () => {
  it('excludes Draft, Archived, and other-semester events from eligible events', () => {
    const eligible = getEligibleEvents(sampleEvents, DEFAULT_ATTENDANCE_POLICY, 'fall_2026_27');
    expect(eligible.map((e) => e.eventId)).toEqual(['e1', 'e2']);
  });

  it('calculates event-count attendance percentage and earned credit hours accurately', () => {
    const metrics = calculateAttendanceMetrics(
      sampleAttendance,
      sampleEvents,
      DEFAULT_ATTENDANCE_POLICY,
      'fall_2026_27'
    );
    expect(metrics.totalEventsConducted).toBe(2);
    expect(metrics.eventsAttended).toBe(1);
    expect(metrics.totalCreditHoursEarned).toBe(3);
    expect(metrics.attendancePercentage).toBe(50);
    expect(metrics.numerator).toBe(1);
    expect(metrics.denominator).toBe(2);
  });

  it('computes O(1) percentages directly from materialized summary counters', () => {
    const res = computePercentageFromCounters({
      eventsAttended: 12,
      eligibleEventCount: 20,
      totalCreditHours: 45,
      policy: DEFAULT_ATTENDANCE_POLICY,
    });
    expect(res.attendancePercentage).toBe(60);
    expect(res.numerator).toBe(12);
    expect(res.denominator).toBe(20);
  });

  it('returns 0% with clear explanation when no eligible events exist', () => {
    const metrics = calculateAttendanceMetrics(
      [],
      sampleEvents.filter((e) => e.status === 'Draft'),
      DEFAULT_ATTENDANCE_POLICY,
      'fall_2026_27'
    );
    expect(metrics.totalEventsConducted).toBe(0);
    expect(metrics.attendancePercentage).toBe(0);
    expect(metrics.policyExplanation).toContain('No published eligible NSS events');
  });

  it('supports credit-hour policy mode when configured by NSS admin', () => {
    const metrics = calculateAttendanceMetrics(
      sampleAttendance,
      sampleEvents,
      {
        ...DEFAULT_ATTENDANCE_POLICY,
        calculationMode: 'credit_hours',
        targetCreditHours: 10,
      },
      'fall_2026_27'
    );
    expect(metrics.attendancePercentage).toBe(30);
    expect(metrics.numerator).toBe(3);
    expect(metrics.denominator).toBe(10);
  });
});

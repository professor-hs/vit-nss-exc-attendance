import type { Handler } from '@netlify/functions';
import type {
  AttendanceRecord,
  NssEvent,
  StudentRosterEntry,
  StudentSummaryDoc,
} from '../../shared/types';
import { buildCsvContent } from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { csvResponse, handleError, HttpError, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { getSemesterById } from './lib/semesters';

type ExportType = 'complete' | 'event-wise' | 'student-wise' | 'credit-summary';

/**
 * Scalable CSV Export Endpoint:
 * - `event-wise`: reads ONLY the `events` collection using maintained `attendanceCount` & `totalHoursDistributed`.
 * - `student-wise` & `credit-summary`: reads indexed `studentSummaries` & `studentRoster` (no full `attendance` scan!).
 * - `complete`: uses indexed `semesterId` / `eventId` queries on `attendance`.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'export_reports',
    });

    const type = (event.queryStringParameters?.type?.trim() || 'complete') as ExportType;
    const policy = await getAttendancePolicy();
    const semesterIdParam = (
      event.queryStringParameters?.semesterId?.trim().toLowerCase() ||
      policy.activeSemesterId
    );
    const eventIdParam = event.queryStringParameters?.eventId?.trim() || '';
    const facultyIdParam = (event.queryStringParameters?.facultyId ?? '').trim().toLowerCase();
    const dateFrom = event.queryStringParameters?.dateFrom?.trim() || '';
    const dateTo = event.queryStringParameters?.dateTo?.trim() || '';

    const allowedTypes: ExportType[] = [
      'complete',
      'event-wise',
      'student-wise',
      'credit-summary',
    ];
    if (!allowedTypes.includes(type)) {
      throw new HttpError(400, `Unsupported export type: ${type}`, 'INVALID_EXPORT_TYPE');
    }

    const db = getAdminDb();
    const dateTag = new Date().toISOString().slice(0, 10);

    await recordAuditLog({
      action: 'REPORT_EXPORTED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId: eventIdParam && eventIdParam !== 'ALL' ? eventIdParam : null,
      semesterId: semesterIdParam === 'all' ? null : semesterIdParam,
      description: `Exported "${type}" CSV report (semester: ${semesterIdParam}).`,
      affectedRecords: 0,
    });

    // 1. Event-wise export: reads ONLY `events` (O(events), typically < 100 docs/year)
    if (type === 'event-wise') {
      let eventsQuery: FirebaseFirestore.Query = db.collection('events');
      if (semesterIdParam !== 'all') {
        eventsQuery = eventsQuery.where('semesterId', '==', semesterIdParam);
      }

      const eventsSnap = await eventsQuery.get();
      let events: NssEvent[] = eventsSnap.docs.map((doc) => ({
        ...(doc.data() as NssEvent),
        eventId: doc.id,
        attendanceCount: Number(doc.get('attendanceCount') ?? 0),
        totalHoursDistributed: Number(doc.get('totalHoursDistributed') ?? 0),
      }));

      if (eventIdParam && eventIdParam !== 'ALL') {
        events = events.filter((e) => e.eventId === eventIdParam);
      }
      if (dateFrom) events = events.filter((e) => e.eventDate >= dateFrom);
      if (dateTo) events = events.filter((e) => e.eventDate <= dateTo);

      events.sort((a, b) => b.eventDate.localeCompare(a.eventDate));

      const csv = buildCsvContent(
        [
          'S.No',
          'Event ID',
          'Event Name',
          'Event Date',
          'Category',
          'Venue',
          'Semester',
          'Status',
          'Credit Hours per Student',
          'Students Attended',
          'Total EXC Hours Distributed',
        ],
        events.map((e, idx) => [
          idx + 1,
          e.eventId,
          e.eventName,
          e.eventDate,
          e.category,
          e.venue,
          e.semester,
          e.status,
          e.creditHours,
          e.attendanceCount,
          Math.round((e.totalHoursDistributed ?? e.attendanceCount * e.creditHours) * 100) / 100,
        ])
      );
      return csvResponse(`nss-exc-event-wise-attendance-${dateTag}.csv`, csv);
    }

    // 2. Student-wise & Credit-hour summary exports: read ONLY `studentRoster` + materialized `studentSummaries`
    if (type === 'student-wise' || type === 'credit-summary') {
      const targetSemesterId =
        semesterIdParam === 'all' ? policy.activeSemesterId : semesterIdParam;
      const [semesterDoc, rosterSnap, summariesSnap] = await Promise.all([
        getSemesterById(targetSemesterId),
        db.collection('studentRoster').orderBy('registrationNumber', 'asc').get(),
        db
          .collection('studentSummaries')
          .where('semesterId', '==', targetSemesterId)
          .get(),
      ]);

      const eligibleEvents = semesterDoc?.eligibleEventCount ?? 0;
      const summaryByRegNo = new Map<string, StudentSummaryDoc>();
      summariesSnap.docs.forEach((doc) => {
        const s = doc.data() as StudentSummaryDoc;
        summaryByRegNo.set(s.registrationNumber, s);
      });

      let rosterEntries: StudentRosterEntry[] = rosterSnap.docs.map((doc) => ({
        ...(doc.data() as StudentRosterEntry),
        registrationNumber: doc.id,
      }));
      if (facultyIdParam && facultyIdParam !== 'all') {
        rosterEntries = rosterEntries.filter((stu) => stu.facultyId === facultyIdParam);
      }

      if (type === 'student-wise') {
        const csv = buildCsvContent(
          [
            'S.No',
            'Registration Number',
            'Student Name',
            'NSS Faculty',
            'VIT Student Email',
            'Semester',
            'Account Verified',
            'Events Attended',
            'Eligible Events',
            'Total EXC Credit Hours',
            'Attendance Percentage (%)',
          ],
          rosterEntries.map((stu, idx) => {
            const sum = summaryByRegNo.get(stu.registrationNumber);
            return [
              idx + 1,
              stu.registrationNumber,
              stu.studentName || '',
              stu.facultyName || '',
              stu.email,
              semesterDoc?.semesterName ?? targetSemesterId,
              stu.linkedUid ? 'Yes' : 'No',
              sum?.eventsAttended ?? 0,
              eligibleEvents,
              sum?.totalCreditHours ?? 0,
              sum?.attendancePercentage ?? 0,
            ];
          })
        );
        return csvResponse(`nss-exc-student-wise-attendance-${dateTag}.csv`, csv);
      }

      const csv = buildCsvContent(
        [
          'S.No',
          'Registration Number',
          'Student Name',
          'NSS Faculty',
          'VIT Student Email',
          'Semester',
          'Total EXC Credit Hours Earned',
          'Events Attended',
          'Attendance Percentage (%)',
          'Last Updated',
        ],
        rosterEntries.map((stu, idx) => {
          const sum = summaryByRegNo.get(stu.registrationNumber);
          return [
            idx + 1,
            stu.registrationNumber,
            stu.studentName || '',
            stu.facultyName || '',
            stu.email,
            semesterDoc?.semesterName ?? targetSemesterId,
            sum?.totalCreditHours ?? 0,
            sum?.eventsAttended ?? 0,
            sum?.attendancePercentage ?? 0,
            sum?.lastUpdated ?? '',
          ];
        })
      );
      return csvResponse(`nss-exc-credit-hour-summary-${dateTag}.csv`, csv);
    }

    // 3. Complete Attendance Sheet export: indexed query scoped by eventId or semesterId
    let attQuery: FirebaseFirestore.Query = db.collection('attendance');
    if (eventIdParam && eventIdParam !== 'ALL') {
      attQuery = attQuery.where('eventId', '==', eventIdParam);
    } else if (semesterIdParam !== 'all') {
      attQuery = attQuery.where('semesterId', '==', semesterIdParam);
    }

    const [attSnap, rosterSnap] = await Promise.all([
      attQuery.get(),
      db.collection('studentRoster').select('email', 'studentName', 'facultyId', 'facultyName').get(),
    ]);

    const rosterMetaByRegNo = new Map<
      string,
      { email: string; studentName: string; facultyId: string; facultyName: string }
    >();
    rosterSnap.docs.forEach((doc) => {
      rosterMetaByRegNo.set(doc.id, {
        email: (doc.get('email') as string | undefined) ?? '',
        studentName: (doc.get('studentName') as string | undefined) ?? '',
        facultyId: (doc.get('facultyId') as string | undefined) ?? '',
        facultyName: (doc.get('facultyName') as string | undefined) ?? '',
      });
    });

    let records: AttendanceRecord[] = attSnap.docs.map((doc) => ({
      ...(doc.data() as AttendanceRecord),
      attendanceId: doc.id,
    }));

    if (facultyIdParam && facultyIdParam !== 'all') {
      records = records.filter(
        (r) => rosterMetaByRegNo.get(r.registrationNumber)?.facultyId === facultyIdParam
      );
    }
    if (dateFrom) {
      records = records.filter((r) => !r.eventDateSnapshot || r.eventDateSnapshot >= dateFrom);
    }
    if (dateTo) {
      records = records.filter((r) => !r.eventDateSnapshot || r.eventDateSnapshot <= dateTo);
    }

    records.sort((a, b) => {
      const d = (b.eventDateSnapshot || '').localeCompare(a.eventDateSnapshot || '');
      if (d !== 0) return d;
      return a.registrationNumber.localeCompare(b.registrationNumber);
    });

    const csv = buildCsvContent(
      [
        'S.No',
        'Registration Number',
        'Student Name',
        'NSS Faculty',
        'Student Email',
        'Event Name',
        'Event Date',
        'Semester',
        'EXC Credit Hours',
        'Attendance Status',
        'Uploaded At',
      ],
      records.map((r, idx) => {
        const meta = rosterMetaByRegNo.get(r.registrationNumber);
        return [
          idx + 1,
          r.registrationNumber,
          meta?.studentName ?? '',
          meta?.facultyName ?? '',
          meta?.email ?? '',
          r.eventNameSnapshot,
          r.eventDateSnapshot,
          r.semesterSnapshot,
          r.creditHoursSnapshot,
          r.attendanceStatus,
          r.uploadedAt,
        ];
      })
    );
    return csvResponse(`nss-exc-complete-attendance-${dateTag}.csv`, csv);
  } catch (err) {
    return handleError(err);
  }
};

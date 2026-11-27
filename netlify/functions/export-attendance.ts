import type { Handler } from '@netlify/functions';
import * as XLSX from 'xlsx';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type NssEvent,
  type StudentRosterEntry,
  type StudentSummaryDoc,
} from '../../shared/types';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { excelResponse, handleError, HttpError, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { getSemesterById } from './lib/semesters';
import {
  ensureSemesterExcReconciled,
  isStudentInSemesterRoster,
} from './lib/summaries';

type ExportType = 'complete' | 'event-wise' | 'student-wise' | 'credit-summary';

function buildExcelBuffer(
  sheetName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Buffer {
  const aoa = [headers, ...rows];
  const worksheet = XLSX.utils.aoa_to_sheet(aoa);
  worksheet['!cols'] = headers.map((header, colIdx) => {
    const maxLen = Math.max(
      header.length,
      ...rows.slice(0, 500).map((r) => String(r[colIdx] ?? '').length)
    );
    return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
  });

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
  return XLSX.write(workbook, { bookType: 'xlsx', type: 'buffer' }) as Buffer;
}

/**
 * Scalable Excel (.xlsx) Export Endpoint:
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
    const semesterIdParam =
      event.queryStringParameters?.semesterId?.trim().toLowerCase() || policy.activeSemesterId;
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

    await ensureSemesterExcReconciled(semesterIdParam);

    await recordAuditLog({
      action: 'REPORT_EXPORTED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId: eventIdParam && eventIdParam !== 'ALL' ? eventIdParam : null,
      semesterId: semesterIdParam === 'all' ? null : semesterIdParam,
      description: `Exported "${type}" Excel (.xlsx) report (semester: ${semesterIdParam}).`,
      affectedRecords: 0,
    });

    // 1. Event-wise export: reads ONLY `events`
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

      const buf = buildExcelBuffer(
        'Event Attendance',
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
      return excelResponse(`nss-exc-event-wise-attendance-${dateTag}.xlsx`, buf);
    }

    // 2. Student-wise & Credit-hour summary exports
    if (type === 'student-wise' || type === 'credit-summary') {
      const targetSemesterId =
        semesterIdParam === 'all' ? policy.activeSemesterId : semesterIdParam;
      const [semesterDoc, rosterSnap, summariesSnap] = await Promise.all([
        getSemesterById(targetSemesterId),
        db.collection('studentRoster').orderBy('registrationNumber', 'asc').get(),
        db.collection('studentSummaries').where('semesterId', '==', targetSemesterId).get(),
      ]);

      const summaryByRegNo = new Map<string, StudentSummaryDoc>();
      summariesSnap.docs.forEach((doc) => {
        const s = doc.data() as StudentSummaryDoc;
        summaryByRegNo.set(s.registrationNumber, s);
      });

      let rosterEntries: StudentRosterEntry[] = rosterSnap.docs
        .map((doc) => {
          const data = doc.data() as StudentRosterEntry;
          const semFac = data.semesterFaculties?.[targetSemesterId];
          return {
            ...data,
            registrationNumber: doc.id,
            facultyId:
              semFac?.facultyId ??
              (targetSemesterId === DEFAULT_SEMESTER_ID || data.semesterId === targetSemesterId
                ? data.facultyId
                : '') ??
              '',
            facultyName:
              semFac?.facultyName ??
              (targetSemesterId === DEFAULT_SEMESTER_ID || data.semesterId === targetSemesterId
                ? data.facultyName
                : '') ??
              '',
          };
        })
        .filter((stu) => isStudentInSemesterRoster(stu, targetSemesterId));

      if (facultyIdParam && facultyIdParam !== 'all') {
        rosterEntries = rosterEntries.filter((stu) => stu.facultyId === facultyIdParam);
      }

      if (type === 'student-wise') {
        const buf = buildExcelBuffer(
          'Student Attendance',
          [
            'S.No',
            'Programme',
            'Register No',
            'Name',
            'School',
            'NSS Faculty',
            'Semester',
            'Account Verified',
            'Events Attended',
            'Total EXC Credit Hours',
          ],
          rosterEntries.map((stu, idx) => {
            const sum = summaryByRegNo.get(stu.registrationNumber);
            return [
              idx + 1,
              stu.programme || '',
              stu.registrationNumber,
              stu.studentName || '',
              stu.department || '',
              stu.facultyName || '',
              semesterDoc?.semesterName ?? targetSemesterId,
              stu.linkedUid ? 'Yes' : 'No',
              sum?.eventsAttended ?? 0,
              sum?.totalCreditHours ?? 0,
            ];
          })
        );
        return excelResponse(`nss-exc-student-wise-attendance-${dateTag}.xlsx`, buf);
      }

      const buf = buildExcelBuffer(
        'Credit Hour Summary',
        [
          'S.No',
          'Programme',
          'Register No',
          'Name',
          'School',
          'NSS Faculty',
          'Semester',
          'Total EXC Credit Hours Earned',
          'Events Attended',
          'Last Updated',
        ],
        rosterEntries.map((stu, idx) => {
          const sum = summaryByRegNo.get(stu.registrationNumber);
          return [
            idx + 1,
            stu.programme || '',
            stu.registrationNumber,
            stu.studentName || '',
            stu.department || '',
            stu.facultyName || '',
            semesterDoc?.semesterName ?? targetSemesterId,
            sum?.totalCreditHours ?? 0,
            sum?.eventsAttended ?? 0,
            sum?.lastUpdated ?? '',
          ];
        })
      );
      return excelResponse(`nss-exc-credit-hour-summary-${dateTag}.xlsx`, buf);
    }

    // 3. Complete Attendance Sheet export
    let attQuery: FirebaseFirestore.Query = db.collection('attendance');
    if (eventIdParam && eventIdParam !== 'ALL') {
      attQuery = attQuery.where('eventId', '==', eventIdParam);
    } else if (semesterIdParam !== 'all') {
      attQuery = attQuery.where('semesterId', '==', semesterIdParam);
    }

    const [attSnap, rosterSnap] = await Promise.all([
      attQuery.get(),
      db
        .collection('studentRoster')
        .select(
          'studentName',
          'programme',
          'department',
          'facultyId',
          'facultyName',
          'semesterId',
          'semesterIds',
          'semesterFaculties',
          'isActive'
        )
        .get(),
    ]);

    const rosterEntryByRegNo = new Map<string, StudentRosterEntry>();
    rosterSnap.docs.forEach((doc) => {
      rosterEntryByRegNo.set(doc.id, {
        ...(doc.data() as StudentRosterEntry),
        registrationNumber: doc.id,
      });
    });

    const getSemesterFacultyForRecord = (
      entry: StudentRosterEntry | undefined,
      recSemId: string
    ) => {
      if (!entry) return { facultyId: '', facultyName: '' };
      const semFac = entry.semesterFaculties?.[recSemId];
      if (semFac) return semFac;
      if (recSemId === DEFAULT_SEMESTER_ID || entry.semesterId === recSemId) {
        return { facultyId: entry.facultyId ?? '', facultyName: entry.facultyName ?? '' };
      }
      return { facultyId: '', facultyName: '' };
    };

    let records: AttendanceRecord[] = attSnap.docs
      .map((doc) => ({
        ...(doc.data() as AttendanceRecord),
        attendanceId: doc.id,
      }))
      .filter((r) => {
        const recSemId = (
          r.semesterId ||
          (semesterIdParam !== 'all' ? semesterIdParam : DEFAULT_SEMESTER_ID)
        )
          .trim()
          .toLowerCase();
        return isStudentInSemesterRoster(rosterEntryByRegNo.get(r.registrationNumber), recSemId);
      });

    if (facultyIdParam && facultyIdParam !== 'all') {
      records = records.filter((r) => {
        const recSemId = (
          r.semesterId ||
          (semesterIdParam !== 'all' ? semesterIdParam : DEFAULT_SEMESTER_ID)
        )
          .trim()
          .toLowerCase();
        const fac = getSemesterFacultyForRecord(
          rosterEntryByRegNo.get(r.registrationNumber),
          recSemId
        );
        return fac.facultyId === facultyIdParam;
      });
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

    const buf = buildExcelBuffer(
      'Complete Attendance',
      [
        'S.No',
        'Programme',
        'Register No',
        'Name',
        'School',
        'NSS Faculty',
        'Event Name',
        'Event Date',
        'Semester',
        'EXC Credit Hours',
        'Attendance Status',
        'Uploaded At',
      ],
      records.map((r, idx) => {
        const entry = rosterEntryByRegNo.get(r.registrationNumber);
        const recSemId = (
          r.semesterId ||
          (semesterIdParam !== 'all' ? semesterIdParam : DEFAULT_SEMESTER_ID)
        )
          .trim()
          .toLowerCase();
        const fac = getSemesterFacultyForRecord(entry, recSemId);
        return [
          idx + 1,
          entry?.programme ?? '',
          r.registrationNumber,
          entry?.studentName ?? '',
          entry?.department ?? '',
          fac.facultyName,
          r.eventNameSnapshot,
          r.eventDateSnapshot,
          r.semesterSnapshot,
          r.creditHoursSnapshot,
          r.attendanceStatus,
          r.uploadedAt,
        ];
      })
    );
    return excelResponse(`nss-exc-complete-attendance-${dateTag}.xlsx`, buf);
  } catch (err) {
    return handleError(err);
  }
};

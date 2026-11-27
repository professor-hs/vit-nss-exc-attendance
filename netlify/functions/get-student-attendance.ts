import type { Handler } from '@netlify/functions';
import type { AttendanceRecord, NssEvent } from '../../shared/types';
import { normalizeRegistrationNumber } from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';

/**
 * Student Attendance Endpoint (Present + Absent Events):
 * - Fetches ONLY the authenticated student's Present records + the semester's Published/Completed events.
 * - Synthesizes Absent rows cleanly for every eligible Published/Completed event not marked Present,
 *   without bloating Firestore with absent documents for 2,000–10,000 students.
 * - Supports status filtering (`ALL` | `Present` | `Absent`), search, date sort, and pagination.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event, {
      requireVerifiedStudent: true,
    });

    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    const statusParam = (event.queryStringParameters?.status ?? 'ALL').trim();
    const searchParam = event.queryStringParameters?.search?.trim().toLowerCase() ?? '';
    const sortDir: 'asc' | 'desc' =
      event.queryStringParameters?.sort === 'asc' ? 'asc' : 'desc';
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);
    const offset =
      cursorValues && typeof cursorValues[0] === 'number' && cursorValues[0] >= 0
        ? cursorValues[0]
        : 0;

    // Strict student data isolation
    let targetRegNo: string;
    if (authCtx.isAdmin && requestedRegNo) {
      targetRegNo = normalizeRegistrationNumber(requestedRegNo);
    } else {
      if (!authCtx.userProfile.registrationNumber) {
        throw new HttpError(
          403,
          'No verified registration number is linked to your account.',
          'STUDENT_NOT_VERIFIED'
        );
      }
      targetRegNo = authCtx.userProfile.registrationNumber;
    }

    const db = getAdminDb();
    let attQuery: FirebaseFirestore.Query = db
      .collection('attendance')
      .where('registrationNumber', '==', targetRegNo);

    let eventsQuery: FirebaseFirestore.Query = db.collection('events');

    if (semesterIdParam && semesterIdParam !== 'all') {
      attQuery = attQuery.where('semesterId', '==', semesterIdParam);
      eventsQuery = eventsQuery.where('semesterId', '==', semesterIdParam);
    }

    const [attSnap, eventsSnap] = await Promise.all([attQuery.get(), eventsQuery.get()]);

    const presentRecords: AttendanceRecord[] = attSnap.docs.map((doc) => ({
      ...(doc.data() as AttendanceRecord),
      attendanceId: doc.id,
      attendanceStatus: 'Present',
    }));

    const attendedEventIds = new Set(presentRecords.map((r) => r.eventId));

    const absentRecords: AttendanceRecord[] = [];
    let eligibleEventHoursSum = 0;
    eventsSnap.docs.forEach((doc) => {
      const evt = doc.data() as NssEvent;
      const eventId = doc.id;
      const isPublishedOrCompleted = evt.status === 'Published' || evt.status === 'Completed';
      if (!isPublishedOrCompleted || evt.eligibleForAttendance === false) {
        return;
      }
      eligibleEventHoursSum += Number(evt.creditHours) || 0;
      if (attendedEventIds.has(eventId)) {
        return;
      }

      absentRecords.push({
        attendanceId: `absent_${eventId}_${targetRegNo}`,
        eventId,
        semesterId: evt.semesterId,
        eventNameSnapshot: evt.eventName,
        eventDateSnapshot: evt.eventDate,
        categorySnapshot: evt.category || 'NSS Activity',
        semesterSnapshot: evt.semester,
        registrationNumber: targetRegNo,
        creditHoursSnapshot: 0,
        eventCreditHours: evt.creditHours,
        attendanceStatus: 'Absent',
        markedBy: '',
        uploadedAt: '',
      });
    });

    const presentCount = presentRecords.length;
    const absentCount = absentRecords.length;
    const totalCreditHours =
      Math.round(
        presentRecords.reduce((s, r) => s + (Number(r.creditHoursSnapshot) || 0), 0) * 100
      ) / 100;
    const totalPossibleCreditHours = Math.max(
      totalCreditHours,
      Math.round(eligibleEventHoursSum * 100) / 100
    );

    let combined: AttendanceRecord[] =
      statusParam === 'Present'
        ? presentRecords
        : statusParam === 'Absent'
          ? absentRecords
          : [...presentRecords, ...absentRecords];

    if (searchParam) {
      combined = combined.filter(
        (rec) =>
          (rec.eventNameSnapshot || '').toLowerCase().includes(searchParam) ||
          (rec.categorySnapshot || '').toLowerCase().includes(searchParam)
      );
    }

    combined.sort((a, b) => {
      const dateCmp =
        sortDir === 'asc'
          ? (a.eventDateSnapshot || '').localeCompare(b.eventDateSnapshot || '')
          : (b.eventDateSnapshot || '').localeCompare(a.eventDateSnapshot || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.eventNameSnapshot || '').localeCompare(b.eventNameSnapshot || '');
    });

    const totalRecords = combined.length;
    const pageRecords = combined.slice(offset, offset + pageSize);
    const hasMore = offset + pageSize < totalRecords;
    const nextCursor = hasMore ? encodeCursor([offset + pageSize]) : null;

    return jsonResponse(200, {
      registrationNumber: targetRegNo,
      records: pageRecords,
      totalRecords,
      presentCount,
      absentCount,
      totalCreditHours,
      totalPossibleCreditHours,
      pageSize,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    return handleError(err);
  }
};

import type { Handler } from '@netlify/functions';
import type { AttendanceRecord, NssEvent, StudentRosterEntry } from '../../shared/types';
import {
  isValidVitRegistrationNumber,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';
import { enforceRateLimit } from './lib/rateLimit';
import { isStudentInSemesterRoster } from './lib/summaries';

/**
 * Student Attendance Endpoint (Present + Absent Events):
 * - Allows any authenticated VIT Google user (@vitstudent.ac.in / @vit.ac.in) or Admin
 *   to check any valid student's Present and Absent events by registration number.
 * - Synthesizes Absent rows cleanly for every eligible Published/Completed event not marked Present.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event);
    enforceRateLimit(`student-attendance:${authCtx.uid}`, 120, 5 * 60 * 1000);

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

    const targetRegNo = requestedRegNo
      ? normalizeRegistrationNumber(requestedRegNo)
      : authCtx.userProfile.registrationNumber
        ? normalizeRegistrationNumber(authCtx.userProfile.registrationNumber)
        : '';

    if (!targetRegNo) {
      throw new HttpError(
        400,
        'Please enter a VIT Registration Number to view attendance.',
        'MISSING_REG_NO'
      );
    }

    if (!isValidVitRegistrationNumber(targetRegNo)) {
      throw new HttpError(
        400,
        'Invalid VIT Registration Number format. Expected format like 23MID0283 or 25BBA0017.',
        'INVALID_FORMAT'
      );
    }

    const db = getAdminDb();
    const rosterSnap = await db.collection('studentRoster').doc(targetRegNo).get();
    if (!rosterSnap.exists && !authCtx.isAdmin) {
      throw new HttpError(
        404,
        'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.',
        'NOT_FOUND_IN_ROSTER'
      );
    }

    const rosterEntry = rosterSnap.exists
      ? (rosterSnap.data() as StudentRosterEntry)
      : undefined;

    // Strict semester isolation: if student is NOT registered in the requested semester's EXC roster,
    // return an empty attendance list without pulling or mixing records from other semesters.
    if (
      semesterIdParam &&
      semesterIdParam !== 'all' &&
      !isStudentInSemesterRoster(rosterEntry, semesterIdParam)
    ) {
      return jsonResponse(200, {
        registrationNumber: targetRegNo,
        records: [],
        totalRecords: 0,
        presentCount: 0,
        absentCount: 0,
        totalCreditHours: 0,
        totalPossibleCreditHours: 0,
        pageSize,
        nextCursor: null,
        hasMore: false,
      });
    }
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

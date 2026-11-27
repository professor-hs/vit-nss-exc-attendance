import type { Handler } from '@netlify/functions';
import { FieldPath } from 'firebase-admin/firestore';
import type { AttendanceRecord } from '../../shared/types';
import { normalizeRegistrationNumber } from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';

/**
 * Scalable, cursor-paginated Student Attendance Endpoint:
 * Queries ONLY the authenticated student's records using Firestore composite indexes:
 *   attendance(registrationNumber ASC, semesterId ASC, eventDateSnapshot DESC/ASC)
 * Default pageSize is 25 (capped at 50) with opaque cursor-based pagination.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event, {
      requireVerifiedStudent: true,
    });

    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    const searchParam = event.queryStringParameters?.search?.trim().toLowerCase() ?? '';
    const sortDir: 'asc' | 'desc' =
      event.queryStringParameters?.sort === 'asc' ? 'asc' : 'desc';
    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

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
    let baseQuery: FirebaseFirestore.Query = db
      .collection('attendance')
      .where('registrationNumber', '==', targetRegNo);

    if (semesterIdParam && semesterIdParam !== 'all') {
      baseQuery = baseQuery.where('semesterId', '==', semesterIdParam);
    }

    // When searching by event name substring within a single student's records
    // (bounded by at most ~50–100 events/year per student), filter scoped to that student only.
    if (searchParam) {
      const snap = await baseQuery
        .orderBy('eventDateSnapshot', sortDir)
        .limit(200)
        .get();

      const matched: AttendanceRecord[] = snap.docs
        .map((doc) => ({
          ...(doc.data() as AttendanceRecord),
          attendanceId: doc.id,
        }))
        .filter((rec) =>
          (rec.eventNameSnapshot || '').toLowerCase().includes(searchParam)
        );

      const pageItems = matched.slice(0, pageSize);
      const totalCreditHours =
        Math.round(
          matched.reduce((s, r) => s + (Number(r.creditHoursSnapshot) || 0), 0) * 100
        ) / 100;

      return jsonResponse(200, {
        registrationNumber: targetRegNo,
        records: pageItems,
        totalRecords: matched.length,
        totalCreditHours,
        pageSize,
        nextCursor: null,
        hasMore: matched.length > pageSize,
      });
    }

    // Indexed cursor-based pagination (O(pageSize) reads)
    const countSnap = await baseQuery.count().get();
    let orderedQuery = baseQuery
      .orderBy('eventDateSnapshot', sortDir)
      .orderBy(FieldPath.documentId(), sortDir);

    if (cursorValues && cursorValues.length === 2) {
      orderedQuery = orderedQuery.startAfter(cursorValues[0], cursorValues[1]);
    }

    const snap = await orderedQuery.limit(pageSize + 1).get();
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

    const records: AttendanceRecord[] = pageDocs.map((doc) => ({
      ...(doc.data() as AttendanceRecord),
      attendanceId: doc.id,
    }));

    const lastRecord = records[records.length - 1];
    const nextCursor =
      hasMore && lastRecord
        ? encodeCursor([lastRecord.eventDateSnapshot || '', lastRecord.attendanceId])
        : null;

    const pageCreditHours =
      Math.round(
        records.reduce((s, r) => s + (Number(r.creditHoursSnapshot) || 0), 0) * 100
      ) / 100;

    return jsonResponse(200, {
      registrationNumber: targetRegNo,
      records,
      totalRecords: countSnap.data().count,
      totalCreditHours: pageCreditHours,
      pageSize,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    return handleError(err);
  }
};

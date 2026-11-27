import type { Handler } from '@netlify/functions';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type NssEvent,
  type StudentRosterEntry,
} from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';
import {
  ensureSemesterExcReconciled,
  fetchDocsInChunks,
  isStudentInSemesterRoster,
} from './lib/summaries';

/**
 * Cursor-paginated event participation endpoint for Admins.
 * Fetches ONLY registered EXC students' attendance records for a specific `eventId` in pages of 25–50.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'view_students',
    });

    const eventId = event.queryStringParameters?.eventId?.trim();
    if (!eventId) {
      throw new HttpError(400, 'eventId query parameter is required.', 'MISSING_EVENT_ID');
    }

    const pageSize = Math.min(
      50,
      Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
    );
    const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

    const db = getAdminDb();
    const eventSnap = await db.collection('events').doc(eventId).get();
    const eventData = eventSnap.exists ? (eventSnap.data() as NssEvent) : null;
    const eventSemesterId = (eventData?.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();

    await ensureSemesterExcReconciled(eventSemesterId);

    const baseQuery = db.collection('attendance').where('eventId', '==', eventId);
    const countSnap = await baseQuery.count().get();

    let orderedQuery = baseQuery.orderBy('uploadedAt', 'desc');
    if (cursorValues && cursorValues.length === 1) {
      orderedQuery = orderedQuery.startAfter(cursorValues[0]);
    }

    const snap = await orderedQuery.limit(pageSize + 1).get();
    const hasMore = snap.docs.length > pageSize;
    const pageDocs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

    const records: AttendanceRecord[] = pageDocs.map((doc) => ({
      ...(doc.data() as AttendanceRecord),
      attendanceId: doc.id,
    }));

    const rosterMap = await fetchDocsInChunks<StudentRosterEntry>(
      'studentRoster',
      records.map((r) => r.registrationNumber)
    );

    const items = records
      .filter((rec) =>
        isStudentInSemesterRoster(rosterMap.get(rec.registrationNumber), eventSemesterId)
      )
      .map((rec) => {
        const stu = rosterMap.get(rec.registrationNumber);
        return {
          ...rec,
          studentName: stu?.studentName || '',
          email: stu?.email || '',
          department: stu?.department || '',
        };
      });

    const last = records[records.length - 1];
    const nextCursor = hasMore && last ? encodeCursor([last.uploadedAt]) : null;

    return jsonResponse(200, {
      eventId,
      items,
      totalCount: countSnap.data().count,
      pageSize,
      nextCursor,
      hasMore,
    });
  } catch (err) {
    return handleError(err);
  }
};

import type { Handler } from '@netlify/functions';
import { computePercentageFromCounters } from '../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type EventStatus,
  type NssEvent,
  type StudentSummaryDoc,
} from '../../shared/types';
import {
  buildStudentSummaryDocId,
  chunkArray,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { getSemesterById } from './lib/semesters';
import {
  fetchDocsInChunks,
  invalidateDashboardCache,
  recalculateSemesterSummaries,
} from './lib/summaries';

interface ArchiveEventRequest {
  eventId?: string;
  action?: 'archive' | 'restore' | 'delete';
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'manage_events',
    });
    const body = parseJsonBody<ArchiveEventRequest>(event);

    const eventId = (body.eventId ?? '').trim();
    const action = body.action ?? 'archive';

    if (!eventId) {
      throw new HttpError(400, 'Event ID is required.', 'MISSING_EVENT_ID');
    }

    const db = getAdminDb();
    const docRef = db.collection('events').doc(eventId);
    const [snap, policy] = await Promise.all([docRef.get(), getAttendancePolicy()]);

    if (!snap.exists) {
      throw new HttpError(404, 'Event not found.', 'EVENT_NOT_FOUND');
    }

    const existing = snap.data() as NssEvent;
    const semesterId = (existing.semesterId || policy.activeSemesterId || DEFAULT_SEMESTER_ID)
      .trim()
      .toLowerCase();
    const now = new Date().toISOString();

    if (action === 'delete') {
      // Permanently delete event AND cleanly cascade-remove any marked attendance records,
      // subtracting credit hours & event counts from affected student summaries (never touching roster).
      const [attSnap, semesterDoc] = await Promise.all([
        db.collection('attendance').where('eventId', '==', eventId).get(),
        getSemesterById(semesterId),
      ]);

      const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
      const attDocs = attSnap.docs;
      let removedAttendanceCount = 0;

      if (attDocs.length > 0) {
        const affectedRegNos = Array.from(
          new Set(
            attDocs
              .map((d) =>
                normalizeRegistrationNumber((d.get('registrationNumber') as string | undefined) || '')
              )
              .filter(Boolean)
          )
        );
        const summaryIds = affectedRegNos.map((regNo) =>
          buildStudentSummaryDocId(semesterId, regNo)
        );
        const summaryMap = await fetchDocsInChunks<StudentSummaryDoc>(
          'studentSummaries',
          summaryIds
        );

        // 180 records × 2 writes (delete attendance + update studentSummary) = 360 writes <= 500 limit
        for (const chunk of chunkArray(attDocs, 180)) {
          const batch = db.batch();
          for (const doc of chunk) {
            const rec = doc.data() as AttendanceRecord;
            batch.delete(doc.ref);
            removedAttendanceCount += 1;

            const regNo = normalizeRegistrationNumber(rec.registrationNumber || '');
            const summaryId = buildStudentSummaryDocId(semesterId, regNo);
            const prevSummary = summaryMap.get(summaryId);
            if (prevSummary && rec.attendanceStatus === 'Present') {
              const removedHours = Number(rec.creditHoursSnapshot) || 0;
              const nextEventsAttended = Math.max(0, (prevSummary.eventsAttended ?? 0) - 1);
              const nextTotalHours = Math.max(
                0,
                Math.round(((prevSummary.totalCreditHours ?? 0) - removedHours) * 100) / 100
              );
              const computed = computePercentageFromCounters({
                eventsAttended: nextEventsAttended,
                eligibleEventCount,
                totalCreditHours: nextTotalHours,
                policy,
              });

              batch.set(
                db.collection('studentSummaries').doc(summaryId),
                {
                  eventsAttended: nextEventsAttended,
                  totalCreditHours: nextTotalHours,
                  eligibleEventCount,
                  attendancePercentage: computed.attendancePercentage,
                  lastUpdated: now,
                },
                { merge: true }
              );
            }
          }
          await batch.commit();
        }
      }

      await docRef.delete();

      await Promise.all([
        recalculateSemesterSummaries(semesterId, policy),
        invalidateDashboardCache(semesterId),
        recordAuditLog({
          action: 'EVENT_DELETED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId,
          semesterId,
          description:
            removedAttendanceCount > 0
              ? `Deleted event "${existing.eventName}" and removed ${removedAttendanceCount} marked attendance record(s).`
              : `Deleted event "${existing.eventName}" (no attendance records present).`,
          affectedRecords: 1 + removedAttendanceCount,
        }),
      ]);

      return jsonResponse(200, {
        eventId,
        deleted: true,
        removedAttendanceCount,
        message:
          removedAttendanceCount > 0
            ? `Deleted "${existing.eventName}" and removed ${removedAttendanceCount} marked attendance record(s).`
            : 'Event deleted successfully.',
      });
    }

    const nextStatus: EventStatus = action === 'restore' ? 'Published' : 'Archived';
    await docRef.update({
      status: nextStatus,
      updatedAt: now,
    });

    // Archiving preserves all historical attendance records while recalculating
    // semester eligible event counts and student attendance percentages.
    const recalc = await recalculateSemesterSummaries(semesterId, policy);
    await invalidateDashboardCache(semesterId);

    await recordAuditLog({
      action: action === 'restore' ? 'EVENT_UPDATED' : 'EVENT_ARCHIVED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId,
      semesterId,
      description: `${action === 'restore' ? 'Restored' : 'Archived'} event "${existing.eventName}" (status -> ${nextStatus}). Recalculated ${recalc.updatedSummaries} student summary record(s).`,
      affectedRecords: 1 + recalc.updatedSummaries,
    });

    return jsonResponse(200, {
      event: {
        ...existing,
        status: nextStatus,
        updatedAt: now,
      },
      message:
        action === 'restore'
          ? 'Event restored to Published status and attendance summaries recalculated.'
          : 'Event archived successfully. Historical attendance preserved and summaries updated.',
    });
  } catch (err) {
    return handleError(err);
  }
};

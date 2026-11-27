import type { Handler } from '@netlify/functions';
import type { EventStatus, NssEvent } from '../../shared/types';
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
import {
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
    const semesterId = existing.semesterId || policy.activeSemesterId;
    const now = new Date().toISOString();

    if (action === 'delete') {
      // Prevent accidental deletion of events containing attendance records
      const attendanceCheck = await db
        .collection('attendance')
        .where('eventId', '==', eventId)
        .limit(1)
        .get();

      if (!attendanceCheck.empty) {
        throw new HttpError(
          409,
          'Cannot delete an event that already has attendance records. Archive the event instead to preserve historical student records.',
          'EVENT_HAS_ATTENDANCE'
        );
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
          description: `Deleted event "${existing.eventName}" (no attendance records present).`,
          affectedRecords: 1,
        }),
      ]);

      return jsonResponse(200, {
        eventId,
        deleted: true,
        message: 'Event deleted successfully.',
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

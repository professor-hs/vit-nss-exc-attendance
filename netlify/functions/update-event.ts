import type { Handler } from '@netlify/functions';
import type { NssEvent } from '../../shared/types';
import { validateEventPayload, type EventPayloadInput } from '../../shared/validation';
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
  invalidateDashboardCache,
  recalculateSemesterSummaries,
} from './lib/summaries';

interface UpdateEventRequest extends EventPayloadInput {
  eventId?: string;
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST', 'PUT', 'PATCH']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'manage_events',
    });
    const body = parseJsonBody<UpdateEventRequest>(event);

    const eventId = (body.eventId ?? '').trim();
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
    const targetSemesterId = (
      body.semesterId ??
      existing.semesterId ??
      policy.activeSemesterId
    )
      .trim()
      .toLowerCase();

    const semesterDoc = await getSemesterById(targetSemesterId);
    const resolvedSemesterName =
      semesterDoc?.semesterName ?? body.semester ?? existing.semester ?? policy.activeSemester;

    const validation = validateEventPayload({
      eventName: body.eventName ?? existing.eventName,
      description: body.description ?? existing.description,
      eventDate: body.eventDate ?? existing.eventDate,
      startTime: body.startTime ?? existing.startTime,
      endTime: body.endTime ?? existing.endTime,
      venue: body.venue ?? existing.venue,
      category: body.category ?? existing.category,
      semesterId: targetSemesterId,
      semester: resolvedSemesterName,
      creditHours: body.creditHours ?? existing.creditHours,
      eligibleForAttendance:
        body.eligibleForAttendance !== undefined
          ? body.eligibleForAttendance
          : existing.eligibleForAttendance !== false,
      status: body.status ?? existing.status,
      notes: body.notes ?? existing.notes,
    });

    if (!validation.valid || !validation.data) {
      throw new HttpError(400, validation.errors.join(' '), 'VALIDATION_ERROR', {
        errors: validation.errors,
      });
    }

    const now = new Date().toISOString();
    const updatedEvent: NssEvent = {
      ...existing,
      ...validation.data,
      eventId,
      attendanceCount: existing.attendanceCount ?? 0,
      totalHoursDistributed: existing.totalHoursDistributed ?? 0,
      createdBy: existing.createdBy,
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    await docRef.set(updatedEvent, { merge: true });

    // Recalculate affected semester summaries whenever status or semester changes
    const affectedSemesters = Array.from(
      new Set([existing.semesterId || policy.activeSemesterId, updatedEvent.semesterId])
    );

    const statusChanged = existing.status !== updatedEvent.status;
    const semesterChanged = existing.semesterId !== updatedEvent.semesterId;
    const eligibilityChanged =
      (existing.eligibleForAttendance !== false) !==
      (updatedEvent.eligibleForAttendance !== false);

    if (statusChanged || semesterChanged || eligibilityChanged) {
      for (const semId of affectedSemesters) {
        await recalculateSemesterSummaries(semId, policy);
        await invalidateDashboardCache(semId);
      }
    } else {
      await invalidateDashboardCache(updatedEvent.semesterId);
    }

    await recordAuditLog({
      action: 'EVENT_UPDATED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      eventId,
      semesterId: updatedEvent.semesterId,
      description: `Updated event "${updatedEvent.eventName}" (date: ${updatedEvent.eventDate}, hours: ${updatedEvent.creditHours}, status: ${updatedEvent.status}).`,
      affectedRecords: 1,
    });

    return jsonResponse(200, {
      event: updatedEvent,
      message: 'Event updated successfully.',
    });
  } catch (err) {
    return handleError(err);
  }
};

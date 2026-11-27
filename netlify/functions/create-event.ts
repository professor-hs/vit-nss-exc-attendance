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

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'manage_events',
    });
    const body = parseJsonBody<EventPayloadInput>(event);
    const policy = await getAttendancePolicy();

    const targetSemesterId = (body.semesterId || policy.activeSemesterId).trim().toLowerCase();
    const semesterDoc = await getSemesterById(targetSemesterId);
    if (!semesterDoc) {
      throw new HttpError(
        400,
        `Semester "${targetSemesterId}" does not exist. Create it under Admin Settings -> Semesters first.`,
        'INVALID_SEMESTER'
      );
    }

    const validation = validateEventPayload({
      ...body,
      semesterId: semesterDoc.semesterId,
      semester: semesterDoc.semesterName,
    });

    if (!validation.valid || !validation.data) {
      throw new HttpError(400, validation.errors.join(' '), 'VALIDATION_ERROR', {
        errors: validation.errors,
      });
    }

    const db = getAdminDb();
    const docRef = db.collection('events').doc();
    const now = new Date().toISOString();

    const newEvent: NssEvent = {
      eventId: docRef.id,
      ...validation.data,
      attendanceCount: 0,
      totalHoursDistributed: 0,
      createdBy: authCtx.uid,
      createdAt: now,
      updatedAt: now,
    };

    await docRef.set(newEvent);

    // Recalculate semester eligibleEventCount and update affected studentSummaries
    await Promise.all([
      recalculateSemesterSummaries(newEvent.semesterId, policy),
      invalidateDashboardCache(newEvent.semesterId),
      recordAuditLog({
        action: 'EVENT_CREATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId: newEvent.eventId,
        semesterId: newEvent.semesterId,
        description: `Created event "${newEvent.eventName}" in ${newEvent.semester} (${newEvent.eventDate}, ${newEvent.creditHours} EXC hrs, status: ${newEvent.status}).`,
        affectedRecords: 1,
      }),
    ]);

    return jsonResponse(201, {
      event: newEvent,
      message: 'Event created successfully.',
    });
  } catch (err) {
    return handleError(err);
  }
};

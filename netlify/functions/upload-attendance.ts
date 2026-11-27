import type { Handler } from '@netlify/functions';
import { computePercentageFromCounters } from '../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type AttendanceRejectionItem,
  type AttendanceUploadLog,
  type AttendanceUploadPreview,
  type NssEvent,
  type StudentRosterEntry,
  type StudentSummaryDoc,
  type UploadBatchDoc,
} from '../../shared/types';
import {
  buildAttendanceDocId,
  buildStudentSummaryDocId,
  chunkArray,
  isValidVitRegistrationNumber,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import {
  processSingleUploadBatch,
  SAFE_STUDENTS_PER_BATCH,
} from './lib/bulkUploadProcessor';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { enforceRateLimit } from './lib/rateLimit';
import { getSemesterById } from './lib/semesters';
import {
  ensureSemesterExcReconciled,
  fetchDocsInChunks,
  invalidateDashboardCache,
  isStudentInSemesterRoster,
} from './lib/summaries';

interface UploadAttendanceRequest {
  mode?: 'preview' | 'init_job' | 'process_batch' | 'retry_failed' | 'remove' | 'submit_zero';
  dryRun?: boolean; // Backward-compatible flag
  eventId?: string;
  registrationNumbers?: string[];
  removeAll?: boolean;
  source?: 'manual' | 'csv';
  uploadId?: string;
  batchIndex?: number;
}

const MAX_RECORDS_PER_UPLOAD = 15_000;
const MAX_REJECTED_ITEMS_IN_RESPONSE = 500;

async function validateAttendanceList(eventId: string, rawList: string[]) {
  const db = getAdminDb();
  const eventSnap = await db.collection('events').doc(eventId).get();
  if (!eventSnap.exists) {
    throw new HttpError(404, 'Selected event was not found.', 'EVENT_NOT_FOUND');
  }

  const nssEvent = eventSnap.data() as NssEvent;
  if (nssEvent.status === 'Archived') {
    throw new HttpError(
      400,
      'Cannot upload attendance to an archived event. Restore the event first if needed.',
      'EVENT_ARCHIVED'
    );
  }

  const seen = new Set<string>();
  const candidateRegNos: string[] = [];
  const rejected: AttendanceRejectionItem[] = [];

  let duplicateCount = 0;
  let invalidCount = 0;

  for (const rawItem of rawList) {
    const normalized = normalizeRegistrationNumber(String(rawItem ?? ''));
    if (!normalized) continue;

    if (!isValidVitRegistrationNumber(normalized)) {
      invalidCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: normalized,
          reason: 'INVALID_FORMAT',
          message: 'Invalid VIT registration number format (expected e.g. 23MID0283).',
        });
      }
      continue;
    }

    if (seen.has(normalized)) {
      duplicateCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: normalized,
          reason: 'DUPLICATE_IN_SUBMISSION',
          message: 'Duplicate entry within this upload submission.',
        });
      }
      continue;
    }

    seen.add(normalized);
    candidateRegNos.push(normalized);
  }

  const attendanceDocIds = candidateRegNos.map((regNo) =>
    buildAttendanceDocId(eventId, regNo)
  );

  const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
  const eventSemesterLabel = nssEvent.semester || eventSemesterId;
  await ensureSemesterExcReconciled(eventSemesterId);

  const [rosterMap, existingAttendanceMap] = await Promise.all([
    fetchDocsInChunks<StudentRosterEntry>('studentRoster', candidateRegNos),
    fetchDocsInChunks<AttendanceRecord>('attendance', attendanceDocIds),
  ]);

  const validRegistrationNumbers: string[] = [];
  let notInRosterCount = 0;
  let alreadyMarkedCount = 0;

  for (const regNo of candidateRegNos) {
    const rosterEntry = rosterMap.get(regNo);
    // STRICT semester-scoped EXC roster check FIRST:
    // Non-EXC attendees and students from other semesters (e.g. Fall) are ALWAYS skipped as NOT_IN_ROSTER
    // so only EXC students registered in this semester are counted!
    if (!isStudentInSemesterRoster(rosterEntry, eventSemesterId)) {
      notInRosterCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: regNo,
          reason: 'NOT_IN_ROSTER',
          message: `Not an EXC student in ${eventSemesterLabel} roster (excluded — only ${eventSemesterLabel} EXC students are counted).`,
        });
      }
      continue;
    }

    const attendanceId = buildAttendanceDocId(eventId, regNo);
    if (existingAttendanceMap.has(attendanceId)) {
      alreadyMarkedCount += 1;
      if (rejected.length < MAX_REJECTED_ITEMS_IN_RESPONSE) {
        rejected.push({
          registrationNumber: regNo,
          reason: 'ALREADY_MARKED',
          message: 'Attendance is already recorded for this student and event.',
        });
      }
      continue;
    }

    validRegistrationNumbers.push(regNo);
  }

  const totalSubmitted =
    validRegistrationNumbers.length +
    duplicateCount +
    invalidCount +
    notInRosterCount +
    alreadyMarkedCount;

  const totalRejectedCount =
    duplicateCount + invalidCount + notInRosterCount + alreadyMarkedCount;

  const validStudentPreview = validRegistrationNumbers.slice(0, 100).map((regNo) => {
    const entry = rosterMap.get(regNo);
    return {
      registrationNumber: regNo,
      studentName: entry?.studentName || '',
      email: entry?.email || '',
      department: entry?.department || '',
    };
  });

  const preview: AttendanceUploadPreview = {
    eventId,
    eventName: nssEvent.eventName,
    eventDate: nssEvent.eventDate,
    semesterId: nssEvent.semesterId || 'fall_2026_27',
    semesterName: nssEvent.semester || 'Fall Semester 2026–27',
    creditHours: nssEvent.creditHours,
    totalSubmitted,
    validCount: validRegistrationNumbers.length,
    duplicateCount,
    invalidCount,
    notInRosterCount,
    alreadyMarkedCount,
    estimatedBatches: Math.ceil(validRegistrationNumbers.length / SAFE_STUDENTS_PER_BATCH),
    batchSize: SAFE_STUDENTS_PER_BATCH,
    validRegistrationNumbers,
    validStudentPreview,
    rejected,
    rejectedTruncated: totalRejectedCount > MAX_REJECTED_ITEMS_IN_RESPONSE,
  };

  return { preview, nssEvent };
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: 'upload_attendance',
    });
    enforceRateLimit(`upload-attendance:${authCtx.uid}`, 120, 5 * 60 * 1000);

    const body = parseJsonBody<UploadAttendanceRequest>(event);
    const mode =
      body.mode ?? (body.dryRun === true ? 'preview' : 'init_job');

    // MODE 1: Process a single batch of an existing upload job (idempotent, ~200 students = ~400 writes)
    if (mode === 'process_batch') {
      const uploadId = (body.uploadId ?? '').trim();
      const batchIndex = Number(body.batchIndex);
      if (!uploadId || !Number.isInteger(batchIndex) || batchIndex < 0) {
        throw new HttpError(400, 'Valid uploadId and batchIndex are required.', 'INVALID_BATCH');
      }

      const outcome = await processSingleUploadBatch(uploadId, batchIndex);
      return jsonResponse(200, outcome);
    }

    // MODE 2: Safely retry all failed batches for an upload job without duplicating records
    if (mode === 'retry_failed') {
      const uploadId = (body.uploadId ?? '').trim();
      if (!uploadId) {
        throw new HttpError(400, 'uploadId is required to retry failed batches.', 'MISSING_UPLOAD_ID');
      }

      const db = getAdminDb();
      const uploadSnap = await db.collection('attendanceUploads').doc(uploadId).get();
      if (!uploadSnap.exists) {
        throw new HttpError(404, 'Upload job not found.', 'UPLOAD_NOT_FOUND');
      }

      const job = uploadSnap.data() as AttendanceUploadLog;
      const failedIndexes = job.failedBatches ?? [];
      if (failedIndexes.length === 0) {
        return jsonResponse(200, {
          uploadJob: job,
          retriedCount: 0,
          message: 'No failed batches to retry.',
        });
      }

      let latestJob = job;
      for (const idx of failedIndexes) {
        const res = await processSingleUploadBatch(uploadId, idx);
        latestJob = res.uploadJob;
      }

      await invalidateDashboardCache(latestJob.semesterId);
      await recordAuditLog({
        action: 'ATTENDANCE_BATCH_RETRIED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId: latestJob.eventId,
        semesterId: latestJob.semesterId,
        description: `Retried ${failedIndexes.length} failed batch(es) for upload ${uploadId}. Total accepted is now ${latestJob.totalAccepted}.`,
        affectedRecords: latestJob.totalAccepted,
      });

      return jsonResponse(200, {
        uploadJob: latestJob,
        retriedCount: failedIndexes.length,
        message: `Retried ${failedIndexes.length} failed batch(es).`,
      });
    }

    // MODE 2b: Remove marked attendance for one, multiple, or all students of an event
    // Atomically deletes `attendance` docs, subtracts hours/counts from `studentSummaries`,
    // recomputes exact `events.attendanceCount`, invalidates dashboard cache, and logs audit trail.
    if (mode === 'remove') {
      const eventId = (body.eventId ?? '').trim();
      const removeAll = body.removeAll === true;
      if (!eventId) {
        throw new HttpError(400, 'Please select an event first.', 'MISSING_EVENT_ID');
      }

      const db = getAdminDb();
      const eventRef = db.collection('events').doc(eventId);
      const [eventSnap, policy] = await Promise.all([eventRef.get(), getAttendancePolicy()]);
      if (!eventSnap.exists) {
        throw new HttpError(404, 'Selected event was not found.', 'EVENT_NOT_FOUND');
      }

      const nssEvent = eventSnap.data() as NssEvent;
      const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
      const semesterDoc = await getSemesterById(eventSemesterId);
      const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;

      const recordsToRemove: Array<{ docId: string; record: AttendanceRecord }> = [];

      if (removeAll) {
        const allAttSnap = await db
          .collection('attendance')
          .where('eventId', '==', eventId)
          .get();
        allAttSnap.docs.forEach((doc) => {
          recordsToRemove.push({
            docId: doc.id,
            record: doc.data() as AttendanceRecord,
          });
        });
      } else {
        const rawRegNos = Array.isArray(body.registrationNumbers)
          ? body.registrationNumbers
          : [];
        const uniqueRegNos = Array.from(
          new Set(
            rawRegNos
              .map((r) => normalizeRegistrationNumber(String(r ?? '')))
              .filter(Boolean)
          )
        );
        if (uniqueRegNos.length === 0) {
          throw new HttpError(
            400,
            'Select or enter at least one student registration number to remove.',
            'MISSING_REG_NO'
          );
        }

        const docIds = uniqueRegNos.map((regNo) => buildAttendanceDocId(eventId, regNo));
        const existingMap = await fetchDocsInChunks<AttendanceRecord>('attendance', docIds);
        existingMap.forEach((record, docId) => {
          recordsToRemove.push({ docId, record });
        });
      }

      if (recordsToRemove.length === 0) {
        return jsonResponse(200, {
          eventId,
          semesterId: eventSemesterId,
          removedCount: 0,
          remainingAttendanceCount: Number(nssEvent.attendanceCount ?? 0),
          removedRegistrationNumbers: [],
          message: 'No matching marked attendance records were found for this event.',
        });
      }

      const affectedRegNos = Array.from(
        new Set(
          recordsToRemove
            .map((item) => normalizeRegistrationNumber(item.record.registrationNumber || ''))
            .filter(Boolean)
        )
      );

      const summaryIds = affectedRegNos.map((regNo) =>
        buildStudentSummaryDocId(eventSemesterId, regNo)
      );
      const summaryMap = await fetchDocsInChunks<StudentSummaryDoc>(
        'studentSummaries',
        summaryIds
      );

      const now = new Date().toISOString();
      // 180 records × 2 writes (delete attendance + update studentSummary) = 360 writes <= 500 limit
      for (const chunk of chunkArray(recordsToRemove, 180)) {
        const batch = db.batch();
        for (const item of chunk) {
          batch.delete(db.collection('attendance').doc(item.docId));

          const regNo = normalizeRegistrationNumber(item.record.registrationNumber || '');
          const summaryId = buildStudentSummaryDocId(eventSemesterId, regNo);
          const prevSummary = summaryMap.get(summaryId);
          if (prevSummary && item.record.attendanceStatus === 'Present') {
            const removedHours = Number(item.record.creditHoursSnapshot) || 0;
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

      // Recompute exact remaining count & hours on the event document so it never drifts
      let remainingAttendanceCount = 0;
      let remainingHours = 0;
      if (!removeAll) {
        const remainingSnap = await db
          .collection('attendance')
          .where('eventId', '==', eventId)
          .select('attendanceStatus', 'creditHoursSnapshot')
          .get();
        remainingSnap.docs.forEach((doc) => {
          if (doc.get('attendanceStatus') === 'Present') {
            remainingAttendanceCount += 1;
            remainingHours += Number(doc.get('creditHoursSnapshot')) || 0;
          }
        });
      }
      remainingHours = Math.round(remainingHours * 100) / 100;

      await eventRef.set(
        {
          attendanceCount: remainingAttendanceCount,
          totalHoursDistributed: remainingHours,
          updatedAt: now,
        },
        { merge: true }
      );

      await invalidateDashboardCache(eventSemesterId);

      const sampleList = affectedRegNos.slice(0, 5).join(', ');
      const suffix = affectedRegNos.length > 5 ? ` +${affectedRegNos.length - 5} more` : '';
      await recordAuditLog({
        action: 'ATTENDANCE_REMOVED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        eventId,
        semesterId: eventSemesterId,
        description: removeAll
          ? `Cleared all ${recordsToRemove.length} marked attendance record(s) from "${nssEvent.eventName}".`
          : `Removed marked attendance for ${recordsToRemove.length} student(s) (${sampleList}${suffix}) from "${nssEvent.eventName}".`,
        affectedRecords: recordsToRemove.length,
      });

      return jsonResponse(200, {
        eventId,
        semesterId: eventSemesterId,
        removedCount: recordsToRemove.length,
        remainingAttendanceCount,
        removedRegistrationNumbers: affectedRegNos,
        message: removeAll
          ? `Cleared all ${recordsToRemove.length} marked attendance record(s) from "${nssEvent.eventName}".`
          : recordsToRemove.length === 1
            ? `Removed marked attendance for ${affectedRegNos[0]} from "${nssEvent.eventName}".`
            : `Removed marked attendance for ${recordsToRemove.length} students from "${nssEvent.eventName}".`,
      });
    }

    // MODE 2c: Explicitly submit attendance as 0 EXC attended (e.g., when no EXC student attended the event)
    if (mode === 'submit_zero') {
      const eventId = (body.eventId ?? '').trim();
      if (!eventId) {
        throw new HttpError(400, 'Please select an event first.', 'MISSING_EVENT_ID');
      }

      const db = getAdminDb();
      const eventRef = db.collection('events').doc(eventId);
      const eventSnap = await eventRef.get();
      if (!eventSnap.exists) {
        throw new HttpError(404, 'Selected event was not found.', 'EVENT_NOT_FOUND');
      }

      const nssEvent = eventSnap.data() as NssEvent;
      if (nssEvent.status === 'Archived') {
        throw new HttpError(
          400,
          'Cannot submit attendance to an archived event. Restore the event first if needed.',
          'EVENT_ARCHIVED'
        );
      }

      const eventSemesterId = (nssEvent.semesterId || DEFAULT_SEMESTER_ID).trim().toLowerCase();
      const uploadRef = db.collection('attendanceUploads').doc();
      const now = new Date().toISOString();

      const jobDoc: AttendanceUploadLog & { baseAlreadyExistingCount: number } = {
        uploadId: uploadRef.id,
        eventId,
        eventName: nssEvent.eventName,
        semesterId: eventSemesterId,
        uploadedBy: authCtx.uid,
        uploadedByEmail: authCtx.email,
        source: 'manual',
        totalSubmitted: 0,
        totalValid: 0,
        totalAccepted: 0,
        totalRejected: 0,
        alreadyExistingCount: 0,
        baseAlreadyExistingCount: 0,
        invalidCount: 0,
        duplicateCount: 0,
        notInRosterCount: 0,
        failedCount: 0,
        totalBatches: 0,
        completedBatches: 0,
        failedBatches: [],
        batchSize: SAFE_STUDENTS_PER_BATCH,
        timestamp: now,
        updatedAt: now,
        uploadStatus: 'completed',
        completedAt: now,
      };

      const writeBatch = db.batch();
      writeBatch.set(uploadRef, jobDoc);
      writeBatch.set(
        eventRef,
        {
          attendanceCount: Number(nssEvent.attendanceCount ?? 0),
          updatedAt: now,
        },
        { merge: true }
      );
      await writeBatch.commit();

      await Promise.all([
        invalidateDashboardCache(eventSemesterId),
        recordAuditLog({
          action: 'ATTENDANCE_UPLOADED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId,
          semesterId: eventSemesterId,
          description: `Submitted attendance for "${nssEvent.eventName}" as 0 EXC students attended.`,
          affectedRecords: 0,
        }),
      ]);

      return jsonResponse(200, {
        uploadJob: jobDoc,
        message: `Attendance submitted for "${nssEvent.eventName}" with 0 EXC students attended.`,
      });
    }

    // MODE 3 & 4: Preview or Initialize Scalable Bulk Upload Job
    const eventId = (body.eventId ?? '').trim();
    const rawList = Array.isArray(body.registrationNumbers) ? body.registrationNumbers : [];
    const source: 'manual' | 'csv' = body.source === 'csv' ? 'csv' : 'manual';

    if (!eventId) {
      throw new HttpError(400, 'Please select an event before uploading attendance.', 'MISSING_EVENT_ID');
    }
    if (rawList.length === 0) {
      throw new HttpError(400, 'No registration numbers were submitted.', 'EMPTY_SUBMISSION');
    }
    if (rawList.length > MAX_RECORDS_PER_UPLOAD) {
      throw new HttpError(
        400,
        `A single upload cannot exceed ${MAX_RECORDS_PER_UPLOAD.toLocaleString()} registration numbers.`,
        'TOO_MANY_RECORDS'
      );
    }

    const { preview } = await validateAttendanceList(eventId, rawList);

    if (mode === 'preview') {
      return jsonResponse(200, preview);
    }

    // Initialize queued upload job + batch documents (200 students / batch -> <= 402 Firestore writes/batch)
    const db = getAdminDb();
    const uploadRef = db.collection('attendanceUploads').doc();
    const now = new Date().toISOString();
    const chunks = chunkArray(preview.validRegistrationNumbers, SAFE_STUDENTS_PER_BATCH);

    const jobDoc: AttendanceUploadLog & { baseAlreadyExistingCount: number } = {
      uploadId: uploadRef.id,
      eventId: preview.eventId,
      eventName: preview.eventName,
      semesterId: preview.semesterId,
      uploadedBy: authCtx.uid,
      uploadedByEmail: authCtx.email,
      source,
      totalSubmitted: preview.totalSubmitted,
      totalValid: preview.validCount,
      totalAccepted: 0,
      totalRejected:
        preview.duplicateCount +
        preview.invalidCount +
        preview.notInRosterCount +
        preview.alreadyMarkedCount,
      alreadyExistingCount: preview.alreadyMarkedCount,
      baseAlreadyExistingCount: preview.alreadyMarkedCount,
      invalidCount: preview.invalidCount,
      duplicateCount: preview.duplicateCount,
      notInRosterCount: preview.notInRosterCount,
      failedCount: 0,
      totalBatches: chunks.length,
      completedBatches: 0,
      failedBatches: [],
      batchSize: SAFE_STUDENTS_PER_BATCH,
      timestamp: now,
      updatedAt: now,
      uploadStatus: chunks.length === 0 ? 'completed' : 'queued',
      ...(chunks.length === 0 ? { completedAt: now } : {}),
    };

    // Persist job + batch manifests atomically (max ~75 batch docs for 15,000 students, well under 500 writes)
    const initBatch = db.batch();
    initBatch.set(uploadRef, jobDoc);

    chunks.forEach((regChunk, idx) => {
      const batchDoc: UploadBatchDoc = {
        batchIndex: idx,
        registrationNumbers: regChunk,
        status: 'pending',
        acceptedCount: 0,
        alreadyMarkedCount: 0,
        failedCount: 0,
        attempts: 0,
        updatedAt: now,
      };
      initBatch.set(uploadRef.collection('batches').doc(String(idx)), batchDoc);
    });

    await initBatch.commit();

    if (chunks.length === 0) {
      await Promise.all([
        db.collection('events').doc(preview.eventId).set(
          {
            updatedAt: now,
          },
          { merge: true }
        ),
        invalidateDashboardCache(preview.semesterId),
        recordAuditLog({
          action: 'ATTENDANCE_UPLOADED',
          performedBy: authCtx.uid,
          performedByEmail: authCtx.email,
          eventId: preview.eventId,
          semesterId: preview.semesterId,
          description: `Submitted attendance (${source.toUpperCase()}) for "${preview.eventName}": 0 new EXC students matched (${preview.notInRosterCount} non-EXC/other-semester excluded, ${preview.alreadyMarkedCount} already marked out of ${preview.totalSubmitted} submitted).`,
          affectedRecords: 0,
        }),
      ]);
    }

    return jsonResponse(202, {
      uploadJob: jobDoc,
      preview,
      message:
        chunks.length === 0
          ? `Attendance submitted for "${preview.eventName}" with 0 new EXC students matched.`
          : `Upload job ${uploadRef.id} queued across ${chunks.length} safe batch(es) of up to ${SAFE_STUDENTS_PER_BATCH} records each.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

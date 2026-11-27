import { FieldValue } from 'firebase-admin/firestore';
import { computePercentageFromCounters } from '../../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type AttendanceRecord,
  type AttendanceUploadLog,
  type NssEvent,
  type StudentRosterEntry,
  type StudentSummaryDoc,
  type UploadBatchDoc,
} from '../../../shared/types';
import {
  buildAttendanceDocId,
  buildStudentSummaryDocId,
} from '../../../shared/validation';
import { recordAuditLog } from './audit';
import { getAdminDb } from './firebaseAdmin';
import { getAttendancePolicy } from './policy';
import { getSemesterById } from './semesters';
import {
  fetchDocsInChunks,
  invalidateDashboardCache,
  isStudentInSemesterRoster,
} from './summaries';

/**
 * Each student attendance record writes 2 documents atomically:
 *   1) attendance/{eventId}_{registrationNumber}
 *   2) studentSummaries/{semesterId}_{registrationNumber}
 * 200 students × 2 writes = 400 writes + 2 metadata writes = 402 writes max,
 * strictly below Firestore's 500-write batch limit for operational safety.
 */
export const SAFE_STUDENTS_PER_BATCH = 200;

export interface BatchProcessOutcome {
  batchIndex: number;
  status: 'completed' | 'failed';
  acceptedCount: number;
  alreadyMarkedCount: number;
  failedCount: number;
  error?: string;
}

/**
 * Idempotently processes a single batch of up to 200 students inside an atomic
 * Firestore WriteBatch. If retried after a partial/transient failure, existing
 * deterministic attendance docs are skipped and never duplicated.
 */
export async function processSingleUploadBatch(
  uploadId: string,
  batchIndex: number
): Promise<{ batchOutcome: BatchProcessOutcome; uploadJob: AttendanceUploadLog }> {
  const db = getAdminDb();
  const uploadRef = db.collection('attendanceUploads').doc(uploadId);
  const batchRef = uploadRef.collection('batches').doc(String(batchIndex));

  const [uploadSnap, batchSnap] = await Promise.all([uploadRef.get(), batchRef.get()]);

  if (!uploadSnap.exists) {
    throw new Error(`Upload job ${uploadId} not found.`);
  }
  if (!batchSnap.exists) {
    throw new Error(`Batch #${batchIndex} not found for upload job ${uploadId}.`);
  }

  const uploadJob = uploadSnap.data() as AttendanceUploadLog;
  const batchDoc = batchSnap.data() as UploadBatchDoc;

  // Idempotent short-circuit: already completed batch is never re-applied
  if (batchDoc.status === 'completed') {
    return {
      batchOutcome: {
        batchIndex,
        status: 'completed',
        acceptedCount: batchDoc.acceptedCount,
        alreadyMarkedCount: batchDoc.alreadyMarkedCount,
        failedCount: 0,
      },
      uploadJob,
    };
  }

  const eventRef = db.collection('events').doc(uploadJob.eventId);
  const [eventSnap, policy, semesterDoc] = await Promise.all([
    eventRef.get(),
    getAttendancePolicy(),
    getSemesterById(uploadJob.semesterId),
  ]);

  if (!eventSnap.exists) {
    throw new Error(`Event ${uploadJob.eventId} no longer exists.`);
  }

  const nssEvent = eventSnap.data() as NssEvent;
  const effectiveSemesterId = (
    nssEvent.semesterId ||
    uploadJob.semesterId ||
    DEFAULT_SEMESTER_ID
  )
    .trim()
    .toLowerCase();
  const eligibleEventCount = semesterDoc?.eligibleEventCount ?? 0;
  const semesterName = semesterDoc?.semesterName ?? nssEvent.semester;
  const regNos = batchDoc.registrationNumbers;
  const now = new Date().toISOString();

  await batchRef.set(
    {
      status: 'processing',
      attempts: (batchDoc.attempts ?? 0) + 1,
      updatedAt: now,
    },
    { merge: true }
  );

  try {
    const attendanceIds = regNos.map((r) => buildAttendanceDocId(uploadJob.eventId, r));
    const summaryIds = regNos.map((r) => buildStudentSummaryDocId(effectiveSemesterId, r));

    const [existingAttendance, existingSummaries, rosterMap] = await Promise.all([
      fetchDocsInChunks<AttendanceRecord>('attendance', attendanceIds),
      fetchDocsInChunks<StudentSummaryDoc>('studentSummaries', summaryIds),
      fetchDocsInChunks<StudentRosterEntry>('studentRoster', regNos),
    ]);

    const writeBatch = db.batch();
    let acceptedCount = 0;
    let alreadyMarkedCount = 0;

    for (const regNo of regNos) {
      const rosterEntry = rosterMap.get(regNo);
      // Strict semester isolation guard: never write attendance or summary for a student not in this semester's EXC roster
      if (!isStudentInSemesterRoster(rosterEntry, effectiveSemesterId)) {
        continue;
      }

      const attendanceId = buildAttendanceDocId(uploadJob.eventId, regNo);
      if (existingAttendance.has(attendanceId)) {
        alreadyMarkedCount += 1;
        continue;
      }

      // 1) Write individual normalized attendance document (authoritative event credit hours)
      const attendanceRecord: AttendanceRecord = {
        attendanceId,
        eventId: uploadJob.eventId,
        semesterId: effectiveSemesterId,
        eventNameSnapshot: nssEvent.eventName,
        eventDateSnapshot: nssEvent.eventDate,
        categorySnapshot: nssEvent.category || 'Community Service',
        semesterSnapshot: semesterName,
        registrationNumber: regNo,
        creditHoursSnapshot: nssEvent.creditHours,
        attendanceStatus: 'Present',
        markedBy: uploadJob.uploadedBy,
        uploadedAt: now,
      };

      writeBatch.create(db.collection('attendance').doc(attendanceId), attendanceRecord);

      // 2) Atomically update materialized student summary doc for THIS semester ONLY (never modifies studentRoster!)
      const summaryId = buildStudentSummaryDocId(effectiveSemesterId, regNo);
      const prevSummary = existingSummaries.get(summaryId);
      const semFac = rosterEntry?.semesterFaculties?.[effectiveSemesterId];

      const nextEventsAttended = (prevSummary?.eventsAttended ?? 0) + 1;
      const nextTotalHours =
        Math.round(((prevSummary?.totalCreditHours ?? 0) + nssEvent.creditHours) * 100) / 100;

      const computed = computePercentageFromCounters({
        eventsAttended: nextEventsAttended,
        eligibleEventCount,
        totalCreditHours: nextTotalHours,
        policy,
      });

      const nextSummary: StudentSummaryDoc = {
        summaryId,
        registrationNumber: regNo,
        studentName: prevSummary?.studentName ?? rosterEntry?.studentName ?? '',
        programme: prevSummary?.programme ?? rosterEntry?.programme ?? '',
        email: prevSummary?.email ?? rosterEntry?.email ?? '',
        facultyId: prevSummary?.facultyId || semFac?.facultyId || rosterEntry?.facultyId || '',
        facultyName:
          prevSummary?.facultyName || semFac?.facultyName || rosterEntry?.facultyName || '',
        department: prevSummary?.department ?? rosterEntry?.department ?? '',
        academicYear: prevSummary?.academicYear ?? rosterEntry?.academicYear ?? '',
        semesterId: effectiveSemesterId,
        semesterName,
        enrolledInRoster: true,
        isActive: rosterEntry ? rosterEntry.isActive !== false : true,
        isVerified: prevSummary?.isVerified ?? Boolean(rosterEntry?.linkedUid),
        linkedUid: prevSummary?.linkedUid ?? rosterEntry?.linkedUid ?? null,
        eventsAttended: nextEventsAttended,
        totalCreditHours: nextTotalHours,
        eligibleEventCount,
        attendancePercentage: computed.attendancePercentage,
        lastUpdated: now,
      };

      writeBatch.set(db.collection('studentSummaries').doc(summaryId), nextSummary, {
        merge: true,
      });

      acceptedCount += 1;
    }

    // 3) Atomically increment maintained counters on the event document
    if (acceptedCount > 0) {
      writeBatch.update(eventRef, {
        attendanceCount: FieldValue.increment(acceptedCount),
        totalHoursDistributed: FieldValue.increment(
          Math.round(acceptedCount * nssEvent.creditHours * 100) / 100
        ),
        updatedAt: now,
      });
    }

    // 4) Mark this batch doc completed atomically in the same WriteBatch
    writeBatch.set(
      batchRef,
      {
        status: 'completed',
        acceptedCount,
        alreadyMarkedCount,
        failedCount: 0,
        lastError: FieldValue.delete(),
        updatedAt: now,
      },
      { merge: true }
    );

    await writeBatch.commit();

    const refreshedJob = await reconcileUploadJobStatus(uploadId);
    return {
      batchOutcome: {
        batchIndex,
        status: 'completed',
        acceptedCount,
        alreadyMarkedCount,
        failedCount: 0,
      },
      uploadJob: refreshedJob,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Batch write failed.';
    await batchRef.set(
      {
        status: 'failed',
        failedCount: regNos.length,
        lastError: errorMsg,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );

    const refreshedJob = await reconcileUploadJobStatus(uploadId);
    return {
      batchOutcome: {
        batchIndex,
        status: 'failed',
        acceptedCount: 0,
        alreadyMarkedCount: 0,
        failedCount: regNos.length,
        error: errorMsg,
      },
      uploadJob: refreshedJob,
    };
  }
}

/**
 * Recomputes authoritative aggregate progress on `attendanceUploads/{uploadId}`
 * from its `batches` subcollection. Writes final audit log & invalidates dashboard cache
 * once all batches finish.
 */
export async function reconcileUploadJobStatus(
  uploadId: string
): Promise<AttendanceUploadLog> {
  const db = getAdminDb();
  const uploadRef = db.collection('attendanceUploads').doc(uploadId);
  const [uploadSnap, batchesSnap] = await Promise.all([
    uploadRef.get(),
    uploadRef.collection('batches').get(),
  ]);

  const job = uploadSnap.data() as AttendanceUploadLog;
  const batches = batchesSnap.docs.map((d) => d.data() as UploadBatchDoc);

  let completedBatches = 0;
  let batchAccepted = 0;
  let batchAlreadyMarked = 0;
  let failedCount = 0;
  const failedBatches: number[] = [];
  let hasPendingOrProcessing = false;

  for (const b of batches) {
    if (b.status === 'completed') {
      completedBatches += 1;
      batchAccepted += b.acceptedCount ?? 0;
      batchAlreadyMarked += b.alreadyMarkedCount ?? 0;
    } else if (b.status === 'failed') {
      failedBatches.push(b.batchIndex);
      failedCount += b.failedCount ?? b.registrationNumbers.length;
    } else {
      hasPendingOrProcessing = true;
    }
  }

  failedBatches.sort((a, b) => a - b);

  const alreadyExistingTotal =
    (job.alreadyExistingCount ?? 0) +
    0; // Initial preview alreadyExistingCount is preserved separately via baseAlreadyExisting
  const baseAlready = (job as AttendanceUploadLog & { baseAlreadyExistingCount?: number })
    .baseAlreadyExistingCount ?? alreadyExistingTotal;

  const totalAlreadyExisting = baseAlready + batchAlreadyMarked;
  const totalRejected =
    (job.invalidCount ?? 0) +
    (job.duplicateCount ?? 0) +
    (job.notInRosterCount ?? 0) +
    totalAlreadyExisting +
    failedCount;

  let nextStatus: AttendanceUploadLog['uploadStatus'] = 'processing';
  const now = new Date().toISOString();
  let completedAt = job.completedAt;

  if (!hasPendingOrProcessing) {
    completedAt = now;
    if (failedBatches.length === 0) {
      nextStatus = 'completed';
    } else if (completedBatches > 0) {
      nextStatus = 'completed_with_errors';
    } else {
      nextStatus = 'failed';
    }
  }

  const wasAlreadyTerminal =
    job.uploadStatus === 'completed' ||
    job.uploadStatus === 'completed_with_errors' ||
    job.uploadStatus === 'failed';

  const updated: AttendanceUploadLog = {
    ...job,
    totalAccepted: batchAccepted,
    alreadyExistingCount: totalAlreadyExisting,
    totalRejected,
    failedCount,
    completedBatches,
    failedBatches,
    uploadStatus: nextStatus,
    updatedAt: now,
    ...(completedAt ? { completedAt } : {}),
  };

  await uploadRef.set(updated, { merge: true });

  if (!hasPendingOrProcessing && !wasAlreadyTerminal) {
    await invalidateDashboardCache(job.semesterId);
    await recordAuditLog({
      action: 'ATTENDANCE_UPLOADED',
      performedBy: job.uploadedBy,
      performedByEmail: job.uploadedByEmail,
      eventId: job.eventId,
      semesterId: job.semesterId,
      description: `Bulk attendance upload (${job.source.toUpperCase()}) for "${job.eventName}": ${batchAccepted} uploaded, ${totalAlreadyExisting} already existing, ${failedCount} failed across ${job.totalBatches} batch(es).`,
      affectedRecords: batchAccepted,
    });
  }

  return updated;
}

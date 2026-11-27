import type { Handler } from '@netlify/functions';
import type {
  AttendancePolicyConfig,
  AuditLogEntry,
  EventStatus,
} from '../../shared/types';
import { EVENT_STATUSES } from '../../shared/validation';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';
import { getAttendancePolicy, saveAttendancePolicy } from './lib/policy';
import { listSemesters } from './lib/semesters';
import {
  invalidateDashboardCache,
  recalculateSemesterSummaries,
} from './lib/summaries';

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET', 'POST']);
    const authCtx = await authenticateRequest(event, {
      requireAdmin: true,
      requiredPermission: event.httpMethod === 'POST' ? 'manage_settings' : 'view_audit_logs',
    });
    const db = getAdminDb();

    if (event.httpMethod === 'GET') {
      const pageSize = Math.min(
        50,
        Math.max(10, Number(event.queryStringParameters?.pageSize ?? '25') || 25)
      );
      const cursorValues = decodeCursor(event.queryStringParameters?.cursor);

      let logsQuery: FirebaseFirestore.Query = db
        .collection('auditLogs')
        .orderBy('timestamp', 'desc');

      if (cursorValues && cursorValues.length === 1) {
        logsQuery = logsQuery.startAfter(cursorValues[0]);
      }

      const [policy, semesters, logsSnap, logsCountSnap] = await Promise.all([
        getAttendancePolicy(),
        listSemesters(),
        logsQuery.limit(pageSize + 1).get(),
        db.collection('auditLogs').count().get(),
      ]);

      const hasMoreLogs = logsSnap.docs.length > pageSize;
      const pageDocs = hasMoreLogs ? logsSnap.docs.slice(0, pageSize) : logsSnap.docs;

      const auditLogs: AuditLogEntry[] = pageDocs.map((doc) => ({
        ...(doc.data() as AuditLogEntry),
        logId: doc.id,
      }));

      const lastLog = auditLogs[auditLogs.length - 1];
      const nextLogsCursor =
        hasMoreLogs && lastLog ? encodeCursor([lastLog.timestamp]) : null;

      const allowlistCount = (process.env.ADMIN_ALLOWLIST ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean).length;

      return jsonResponse(200, {
        policy,
        semesters,
        auditLogs,
        totalAuditLogs: logsCountSnap.data().count,
        nextLogsCursor,
        hasMoreLogs,
        securityInfo: {
          adminEmail: authCtx.email,
          allowlistCount,
          authMode: 'Firebase ID Token + Custom Claims / Server ADMIN_ALLOWLIST',
        },
      });
    }

    const body = parseJsonBody<
      Partial<AttendancePolicyConfig> & { action?: 'update_policy' | 'recalculate_summaries'; semesterId?: string }
    >(event);

    const current = await getAttendancePolicy();

    // Explicit summary reconciliation tool for admins
    if (body.action === 'recalculate_summaries') {
      const targetSemesterId = (body.semesterId || current.activeSemesterId).trim().toLowerCase();
      const recalc = await recalculateSemesterSummaries(targetSemesterId, current);
      await invalidateDashboardCache(targetSemesterId);

      await recordAuditLog({
        action: 'SUMMARIES_RECALCULATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        semesterId: targetSemesterId,
        description: `Recalculated ${recalc.updatedSummaries} student summary record(s) for semester ${targetSemesterId} (${recalc.eligibleEventCount} eligible events).`,
        affectedRecords: recalc.updatedSummaries,
      });

      return jsonResponse(200, {
        ...recalc,
        message: `Recalculated ${recalc.updatedSummaries} student summaries (${recalc.eligibleEventCount} eligible events).`,
      });
    }

    const eligibleStatuses = Array.isArray(body.eligibleStatuses)
      ? body.eligibleStatuses.filter((s): s is EventStatus =>
          EVENT_STATUSES.includes(s as EventStatus)
        )
      : current.eligibleStatuses;

    if (eligibleStatuses.length === 0) {
      throw new HttpError(
        400,
        'At least one eligible event status must be selected.',
        'INVALID_POLICY'
      );
    }

    const semesters = await listSemesters();
    const targetSemId = (body.activeSemesterId || current.activeSemesterId).trim().toLowerCase();
    const matchedSem = semesters.find((s) => s.semesterId === targetSemId);

    const nextPolicy = await saveAttendancePolicy(
      {
        activeSemesterId: matchedSem?.semesterId ?? targetSemId,
        activeSemester: matchedSem?.semesterName ?? body.activeSemester ?? current.activeSemester,
        availableSemesters: semesters.map((s) => s.semesterName),
        calculationMode: body.calculationMode ?? current.calculationMode,
        eligibleStatuses,
        targetCreditHours: Number(body.targetCreditHours ?? current.targetCreditHours),
        minimumAttendancePercent: Number(
          body.minimumAttendancePercent ?? current.minimumAttendancePercent
        ),
      },
      authCtx.uid
    );

    // Recalculate active semester studentSummaries to keep percentages consistent with new policy
    const recalc = await recalculateSemesterSummaries(nextPolicy.activeSemesterId, nextPolicy);
    await invalidateDashboardCache(nextPolicy.activeSemesterId);

    await recordAuditLog({
      action: 'POLICY_UPDATED',
      performedBy: authCtx.uid,
      performedByEmail: authCtx.email,
      semesterId: nextPolicy.activeSemesterId,
      description: `Updated attendance policy: semester="${nextPolicy.activeSemester}", mode=${nextPolicy.calculationMode}, eligible=[${nextPolicy.eligibleStatuses.join(', ')}], min=${nextPolicy.minimumAttendancePercent}%. Recomputed ${recalc.updatedSummaries} summaries.`,
      affectedRecords: 1 + recalc.updatedSummaries,
    });

    return jsonResponse(200, {
      policy: nextPolicy,
      message: `Attendance policy saved and ${recalc.updatedSummaries} student summaries updated.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

import type { Handler } from '@netlify/functions';
import { ADMIN_ROLE_LABELS, type AdminRole } from '../../shared/roles';
import type {
  AttendancePolicyConfig,
  AuditLogEntry,
  EventStatus,
} from '../../shared/types';
import { EVENT_STATUSES } from '../../shared/validation';
import {
  listAdminAccessEntries,
  removeAdminAccess,
  upsertAdminAccess,
} from './lib/adminAccess';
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

interface AdminSettingsPostBody extends Partial<AttendancePolicyConfig> {
  action?:
    | 'update_policy'
    | 'recalculate_summaries'
    | 'save_access'
    | 'remove_access';
  semesterId?: string;
  email?: string;
  displayName?: string;
  adminRole?: AdminRole;
}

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

      const [policy, semesters, logsSnap, logsCountSnap, adminAccess] = await Promise.all([
        getAttendancePolicy(),
        listSemesters(),
        logsQuery.limit(pageSize + 1).get(),
        db.collection('auditLogs').count().get(),
        listAdminAccessEntries(),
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

      return jsonResponse(200, {
        policy,
        semesters,
        adminAccess,
        auditLogs,
        totalAuditLogs: logsCountSnap.data().count,
        nextLogsCursor,
        hasMoreLogs,
        securityInfo: {
          adminEmail: authCtx.email,
          allowlistCount: adminAccess.length,
          authMode: 'Firebase ID Token + Server Access Control List',
        },
      });
    }

    const body = parseJsonBody<AdminSettingsPostBody>(event);

    // -------------------------------------------------------------------------
    // Action 1: Add or Update Admin / Editor / Edit Access
    // -------------------------------------------------------------------------
    if (body.action === 'save_access') {
      const email = String(body.email ?? '').trim();
      const displayName = body.displayName !== undefined ? String(body.displayName) : undefined;
      const adminRole = body.adminRole as AdminRole;

      const { entry, entries, isNew } = await upsertAdminAccess({
        email,
        displayName,
        adminRole,
        performedByUid: authCtx.uid,
        performedByEmail: authCtx.email,
      });

      const roleLabel = ADMIN_ROLE_LABELS[entry.adminRole] ?? entry.adminRole;
      await recordAuditLog({
        action: isNew ? 'ADMIN_ACCESS_ADDED' : 'ADMIN_ACCESS_UPDATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: isNew
          ? `Granted ${roleLabel} access to ${entry.email}.`
          : `Updated access for ${entry.email} to ${roleLabel}.`,
        affectedRecords: 1,
      });

      return jsonResponse(200, {
        entry,
        adminAccess: entries,
        message: isNew
          ? `Granted ${roleLabel} access to ${entry.email}.`
          : `Updated ${entry.email} to ${roleLabel}.`,
      });
    }

    // -------------------------------------------------------------------------
    // Action 2: Remove Admin / Editor Access
    // -------------------------------------------------------------------------
    if (body.action === 'remove_access') {
      const email = String(body.email ?? '').trim();
      const { entries } = await removeAdminAccess({
        email,
        performedByUid: authCtx.uid,
        performedByEmail: authCtx.email,
      });

      await recordAuditLog({
        action: 'ADMIN_ACCESS_REMOVED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Revoked administrator/editor access for ${email.toLowerCase()}.`,
        affectedRecords: 1,
      });

      return jsonResponse(200, {
        adminAccess: entries,
        message: `Removed admin/editor access for ${email.toLowerCase()}.`,
      });
    }

    const current = await getAttendancePolicy();

    // -------------------------------------------------------------------------
    // Action 3: Explicit summary reconciliation tool for admins
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // Action 4: Update Attendance Policy
    // -------------------------------------------------------------------------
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

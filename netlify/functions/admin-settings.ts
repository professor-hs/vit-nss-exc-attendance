import type { Handler } from '@netlify/functions';
import { ADMIN_ROLE_LABELS, type AdminRole } from '../../shared/roles';
import type {
  AttendancePolicyConfig,
  AuditLogEntry,
  EventStatus,
} from '../../shared/types';
import { EVENT_STATUSES, chunkArray, normalizeEmail } from '../../shared/validation';
import {
  getEnvAdminRoleMap,
  listAdminAccessEntries,
  removeAdminAccess,
  upsertAdminAccess,
} from './lib/adminAccess';
import { recordAuditLog } from './lib/audit';
import { authenticateRequest } from './lib/authMiddleware';
import { decodeCursor, encodeCursor } from './lib/cursor';
import { getAdminAuth, getAdminDb } from './lib/firebaseAdmin';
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
  reconcileSemesterExcAttendance,
} from './lib/summaries';

interface AdminSettingsPostBody extends Partial<AttendancePolicyConfig> {
  action?:
    | 'update_policy'
    | 'recalculate_summaries'
    | 'save_access'
    | 'remove_access'
    | 'clear_student_logins';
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

    // -------------------------------------------------------------------------
    // Action 2b: Delete all student login accounts & unlink email bindings
    // (Preserves 100% of admin accounts, student roster entries, events, faculties & attendance!)
    // -------------------------------------------------------------------------
    if (body.action === 'clear_student_logins') {
      const auth = getAdminAuth();
      const [activeAdmins, envAdminMap] = await Promise.all([
        listAdminAccessEntries(),
        Promise.resolve(getEnvAdminRoleMap()),
      ]);
      const protectedAdminEmails = new Set<string>([
        normalizeEmail(authCtx.email),
        ...activeAdmins.map((a) => normalizeEmail(a.email)),
        ...Array.from(envAdminMap.keys()),
      ]);

      // 1. Delete all non-admin student users from Firebase Auth
      const uidsToDelete: string[] = [];
      let nextPageToken: string | undefined;
      do {
        const listRes = await auth.listUsers(1000, nextPageToken);
        for (const u of listRes.users) {
          const email = normalizeEmail(u.email ?? '');
          const isClaimAdmin =
            u.customClaims?.admin === true || u.customClaims?.role === 'admin';
          if (u.uid === authCtx.uid || protectedAdminEmails.has(email) || isClaimAdmin) {
            continue;
          }
          uidsToDelete.push(u.uid);
        }
        nextPageToken = listRes.pageToken;
      } while (nextPageToken);

      let deletedAuthUsers = 0;
      for (const uidChunk of chunkArray(uidsToDelete, 500)) {
        const delRes = await auth.deleteUsers(uidChunk);
        deletedAuthUsers += delRes.successCount;
      }

      // 2. Delete all non-admin student docs from Firestore `users/`
      const usersSnap = await db.collection('users').get();
      const userDocsToDelete = usersSnap.docs.filter((doc) => {
        const email = normalizeEmail((doc.get('email') as string | undefined) ?? '');
        const role = (doc.get('role') as string | undefined) ?? 'student';
        return (
          doc.id !== authCtx.uid &&
          role !== 'admin' &&
          !protectedAdminEmails.has(email)
        );
      });

      for (const chunk of chunkArray(userDocsToDelete, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
      }

      // 3. Clear `linkedUid` & `email` bindings on `studentRoster` (KEEP all students intact!)
      const now = new Date().toISOString();
      const rosterSnap = await db.collection('studentRoster').get();
      const rosterToClear = rosterSnap.docs.filter(
        (doc) => Boolean(doc.get('linkedUid')) || Boolean(doc.get('email'))
      );

      for (const chunk of chunkArray(rosterToClear, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => {
          batch.set(
            doc.ref,
            { linkedUid: null, email: '', updatedAt: now },
            { merge: true }
          );
        });
        await batch.commit();
      }

      // 4. Clear `linkedUid`, `isVerified`, `email` on `studentSummaries` (KEEP all credit hours!)
      const summariesSnap = await db.collection('studentSummaries').get();
      const summariesToClear = summariesSnap.docs.filter(
        (doc) =>
          Boolean(doc.get('linkedUid')) ||
          doc.get('isVerified') === true ||
          Boolean(doc.get('email'))
      );

      for (const chunk of chunkArray(summariesToClear, 400)) {
        const batch = db.batch();
        chunk.forEach((doc) => {
          batch.set(
            doc.ref,
            { linkedUid: null, isVerified: false, email: '', lastUpdated: now },
            { merge: true }
          );
        });
        await batch.commit();
      }

      await invalidateDashboardCache();
      await recordAuditLog({
        action: 'STUDENT_LOGINS_CLEARED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Deleted all student login details: ${deletedAuthUsers} Firebase Auth accounts, ${userDocsToDelete.length} user profiles, cleared ${rosterToClear.length} roster links & ${summariesToClear.length} summary links (roster, faculties, events & attendance preserved).`,
        affectedRecords: deletedAuthUsers + userDocsToDelete.length + rosterToClear.length,
      });

      return jsonResponse(200, {
        deletedAuthUsers,
        deletedUserDocs: userDocsToDelete.length,
        clearedRosterLinks: rosterToClear.length,
        clearedSummaries: summariesToClear.length,
        message: `Deleted ${deletedAuthUsers} student login accounts, ${userDocsToDelete.length} student profiles, and cleared ${rosterToClear.length} email/account links. All student roster, faculty, event, and attendance records were preserved.`,
      });
    }

    const current = await getAttendancePolicy();

    // -------------------------------------------------------------------------
    // Action 3: Explicit summary reconciliation tool for admins
    // -------------------------------------------------------------------------
    if (body.action === 'recalculate_summaries') {
      const targetSemesterId = (body.semesterId || current.activeSemesterId).trim().toLowerCase();
      const excSync = await reconcileSemesterExcAttendance(targetSemesterId, current);
      const recalc = await recalculateSemesterSummaries(targetSemesterId, current);
      await invalidateDashboardCache(targetSemesterId);

      await recordAuditLog({
        action: 'SUMMARIES_RECALCULATED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        semesterId: targetSemesterId,
        description: `Reconciled EXC attendance & summaries for ${targetSemesterId}: ${excSync.updatedEvents} event count(s) synced, ${excSync.removedStrayAttendance} non-EXC attendance doc(s) removed, ${recalc.updatedSummaries + excSync.updatedSummaries} summary record(s) updated.`,
        affectedRecords:
          recalc.updatedSummaries +
          excSync.updatedSummaries +
          excSync.updatedEvents +
          excSync.removedStrayAttendance,
      });

      return jsonResponse(200, {
        ...recalc,
        ...excSync,
        message: `Synced EXC attendance for ${targetSemesterId}: ${excSync.updatedEvents} event(s) updated, ${excSync.removedStrayAttendance} non-EXC record(s) removed, and ${recalc.updatedSummaries + excSync.updatedSummaries} summaries recalculated.`,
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

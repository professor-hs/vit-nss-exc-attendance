import type { Handler } from '@netlify/functions';
import type { StudentRosterEntry, UserProfile } from '../../shared/types';
import { normalizeRegistrationNumber } from '../../shared/validation';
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
import { enforceRateLimit } from './lib/rateLimit';
import { getStudentIdentityVerifier } from './lib/studentVerifier';
import {
  invalidateDashboardCache,
  syncVerificationToStudentSummaries,
} from './lib/summaries';

interface VerifyStudentRequest {
  registrationNumber?: string;
}

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    const authCtx = await authenticateRequest(event);

    // Rate-limit verification attempts per user to prevent roster enumeration
    enforceRateLimit(`verify:${authCtx.uid}`, 10, 5 * 60 * 1000);

    const body = parseJsonBody<VerifyStudentRequest>(event);
    const rawRegNo = typeof body.registrationNumber === 'string' ? body.registrationNumber : '';
    const regNo = normalizeRegistrationNumber(rawRegNo);

    if (!regNo) {
      throw new HttpError(400, 'Please enter your VIT Registration Number.', 'MISSING_REG_NO');
    }

    // Prevent changing an already verified registration number without admin intervention
    if (authCtx.userProfile.isVerified && authCtx.userProfile.registrationNumber) {
      if (authCtx.userProfile.registrationNumber === regNo) {
        return jsonResponse(200, {
          user: authCtx.userProfile,
          message: 'Your registration number is already verified.',
        });
      }
      throw new HttpError(
        409,
        `Your Google account is already permanently linked to ${authCtx.userProfile.registrationNumber}. Contact an NSS administrator to request a change.`,
        'ALREADY_LINKED'
      );
    }

    const verifier = getStudentIdentityVerifier();
    const verification = await verifier.verifyStudentOwnership({
      uid: authCtx.uid,
      authenticatedEmail: authCtx.email,
      registrationNumber: regNo,
    });

    if (!verification.verified) {
      const statusCode =
        verification.reason === 'INVALID_FORMAT'
          ? 400
          : verification.reason === 'ALREADY_LINKED_TO_ANOTHER_ACCOUNT'
            ? 409
            : 403;
      throw new HttpError(
        statusCode,
        verification.message,
        verification.reason ?? 'VERIFICATION_FAILED'
      );
    }

    const db = getAdminDb();
    const userRef = db.collection('users').doc(authCtx.uid);
    const rosterRef = db.collection('studentRoster').doc(regNo);
    const now = new Date().toISOString();

    const updatedProfile = await db.runTransaction<UserProfile>(async (tx) => {
      const [userSnap, rosterSnap] = await Promise.all([tx.get(userRef), tx.get(rosterRef)]);

      if (!rosterSnap.exists) {
        throw new HttpError(
          403,
          'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.',
          'NOT_FOUND_IN_ROSTER'
        );
      }

      const rosterData = rosterSnap.data() as StudentRosterEntry;
      if (rosterData.linkedUid && rosterData.linkedUid !== authCtx.uid) {
        throw new HttpError(
          409,
          'This registration number is already linked to another Google account.',
          'ALREADY_LINKED_TO_ANOTHER_ACCOUNT'
        );
      }

      const existingUser = userSnap.exists
        ? (userSnap.data() as UserProfile)
        : authCtx.userProfile;
      if (
        existingUser.isVerified &&
        existingUser.registrationNumber &&
        existingUser.registrationNumber !== regNo
      ) {
        throw new HttpError(
          409,
          'Your account is already linked to a different registration number.',
          'ALREADY_LINKED'
        );
      }

      const nextProfile: UserProfile = {
        ...existingUser,
        uid: authCtx.uid,
        email: authCtx.email,
        displayName:
          rosterData.studentName || existingUser.displayName || authCtx.displayName || '',
        programme: rosterData.programme || existingUser.programme || '',
        facultyId: rosterData.facultyId || existingUser.facultyId || null,
        facultyName: rosterData.facultyName || existingUser.facultyName || '',
        department: rosterData.department || existingUser.department || '',
        academicYear: rosterData.academicYear || existingUser.academicYear || '',
        registrationNumber: regNo,
        role: authCtx.role,
        adminRole: authCtx.adminRole ?? null,
        isVerified: true,
        updatedAt: now,
      };

      tx.set(userRef, nextProfile, { merge: true });
      tx.set(
        rosterRef,
        {
          linkedUid: authCtx.uid,
          email: rosterData.email || authCtx.email,
          updatedAt: now,
        },
        { merge: true }
      );

      return nextProfile;
    });

    await Promise.all([
      syncVerificationToStudentSummaries({
        registrationNumber: regNo,
        isVerified: true,
        linkedUid: authCtx.uid,
        email: authCtx.email,
      }),
      invalidateDashboardCache(),
      recordAuditLog({
        action: 'STUDENT_VERIFIED',
        performedBy: authCtx.uid,
        performedByEmail: authCtx.email,
        description: `Verified and permanently linked ${authCtx.email} to registration number ${regNo}.`,
        affectedRecords: 1,
      }),
    ]);

    return jsonResponse(200, {
      user: updatedProfile,
      message: 'Registration number verified successfully.',
    });
  } catch (err) {
    return handleError(err);
  }
};

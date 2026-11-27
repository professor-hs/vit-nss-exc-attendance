import type { Handler } from '@netlify/functions';
import type { StudentRosterEntry, UserProfile } from '../../shared/types';
import { normalizeRegistrationNumber } from '../../shared/validation';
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

interface VerifyStudentRequest {
  registrationNumber?: string;
}

/**
 * Validates that a registration number exists in the NSS EXC student database
 * and selects it for the authenticated VIT user's dashboard view.
 * No 1-email-to-1-regNo lock — one VIT mail ID can check any student's EXC credit hours.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    const authCtx = await authenticateRequest(event);

    // Generous rate limit so students/coordinators can look up multiple registration numbers
    enforceRateLimit(`verify:${authCtx.uid}`, 60, 5 * 60 * 1000);

    const body = parseJsonBody<VerifyStudentRequest>(event);
    const rawRegNo = typeof body.registrationNumber === 'string' ? body.registrationNumber : '';
    const regNo = normalizeRegistrationNumber(rawRegNo);

    if (!regNo) {
      throw new HttpError(400, 'Please enter a VIT Registration Number.', 'MISSING_REG_NO');
    }

    const verifier = getStudentIdentityVerifier();
    const verification = await verifier.verifyStudentOwnership({
      uid: authCtx.uid,
      authenticatedEmail: authCtx.email,
      registrationNumber: regNo,
      isAdmin: authCtx.isAdmin,
    });

    if (!verification.verified) {
      const statusCode =
        verification.reason === 'INVALID_FORMAT'
          ? 400
          : verification.reason === 'NOT_FOUND_IN_ROSTER'
            ? 404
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
    const [userSnap, rosterSnap] = await Promise.all([userRef.get(), rosterRef.get()]);

    if (!rosterSnap.exists) {
      throw new HttpError(
        404,
        'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.',
        'NOT_FOUND_IN_ROSTER'
      );
    }

    const rosterData = rosterSnap.data() as StudentRosterEntry;
    const existingUser = userSnap.exists
      ? (userSnap.data() as UserProfile)
      : authCtx.userProfile;
    const now = new Date().toISOString();

    // Update only the caller's active viewing session (do NOT lock roster entry to this email/UID)
    const nextProfile: UserProfile = {
      ...existingUser,
      uid: authCtx.uid,
      email: authCtx.email,
      displayName: rosterData.studentName || existingUser.displayName || authCtx.displayName || '',
      programme: rosterData.programme || '',
      facultyId: rosterData.facultyId || null,
      facultyName: rosterData.facultyName || '',
      department: rosterData.department || '',
      academicYear: rosterData.academicYear || '',
      registrationNumber: regNo,
      role: authCtx.role,
      adminRole: authCtx.adminRole ?? null,
      isVerified: true,
      updatedAt: now,
    };

    await userRef.set(nextProfile, { merge: true });

    return jsonResponse(200, {
      user: nextProfile,
      message: `Loaded attendance record for ${regNo}.`,
    });
  } catch (err) {
    return handleError(err);
  }
};

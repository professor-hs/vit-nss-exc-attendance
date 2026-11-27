import type { HandlerEvent } from '@netlify/functions';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  hasAdminPermission,
  type AdminPermission,
  type AdminRole,
} from '../../../shared/roles';
import type { UserProfile, UserRole } from '../../../shared/types';
import { isValidVitStudentEmail, normalizeEmail } from '../../../shared/validation';
import { resolveEffectiveAdminRole } from './adminAccess';
import { getAdminAuth, getAdminDb } from './firebaseAdmin';
import { HttpError } from './http';

export const DOMAIN_RESTRICTION_MESSAGE =
  'Access restricted. Please sign in using your official @vitstudent.ac.in or @vit.ac.in email ID.';

export interface AuthenticatedContext {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  adminRole: AdminRole | null;
  isAdmin: boolean;
  token: DecodedIdToken;
  userProfile: UserProfile;
}

function extractBearerToken(event: HandlerEvent): string {
  const authHeader =
    event.headers.authorization || event.headers.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new HttpError(
      401,
      'Authentication required. Missing Bearer ID token.',
      'UNAUTHENTICATED'
    );
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw new HttpError(401, 'Authentication token is empty.', 'UNAUTHENTICATED');
  }
  return token;
}

/**
 * Verifies Firebase ID Token, validates email verification and domain,
 * enforces granular RBAC permissions, synchronizes `users/{uid}`, and returns trusted context.
 */
export async function authenticateRequest(
  event: HandlerEvent,
  options: {
    requireAdmin?: boolean;
    requiredPermission?: AdminPermission;
    requireVerifiedStudent?: boolean;
  } = {}
): Promise<AuthenticatedContext> {
  const idToken = extractBearerToken(event);
  const auth = getAdminAuth();
  const db = getAdminDb();

  let decodedToken: DecodedIdToken;
  try {
    // Local RS256 JWT verification avoids an extra Identity Toolkit round-trip per call;
    // admin revocation is still enforced immediately via live Firestore `adminAccess` checks below.
    decodedToken = await auth.verifyIdToken(idToken);
  } catch {
    throw new HttpError(
      401,
      'Your authentication session is invalid or has expired. Please sign in again.',
      'INVALID_TOKEN'
    );
  }

  const rawEmail = decodedToken.email;
  if (!rawEmail || decodedToken.email_verified !== true) {
    throw new HttpError(
      403,
      'Your Google account email must be verified to access this portal.',
      'EMAIL_NOT_VERIFIED'
    );
  }

  const email = normalizeEmail(rawEmail);
  const userRef = db.collection('users').doc(decodedToken.uid);

  // Run admin role resolution and user profile lookup in parallel to halve Firestore round-trips
  const [adminRole, userSnap] = await Promise.all([
    resolveEffectiveAdminRole(email, decodedToken),
    userRef.get(),
  ]);
  const isAdmin = adminRole !== null;

  if (!isAdmin && (decodedToken.admin === true || decodedToken.role === 'admin')) {
    try {
      await auth.setCustomUserClaims(decodedToken.uid, {
        admin: false,
        role: 'student',
        adminRole: null,
      });
    } catch (claimErr) {
      console.warn('[Auth] Failed to revoke stale admin custom claim:', claimErr);
    }
  }

  if (!isAdmin && !isValidVitStudentEmail(email)) {
    throw new HttpError(403, DOMAIN_RESTRICTION_MESSAGE, 'INVALID_EMAIL_DOMAIN');
  }

  const role: UserRole = isAdmin ? 'admin' : 'student';

  if (
    isAdmin &&
    (decodedToken.role !== 'admin' || decodedToken.adminRole !== adminRole)
  ) {
    try {
      await auth.setCustomUserClaims(decodedToken.uid, {
        admin: true,
        role: 'admin',
        adminRole,
      });
    } catch (claimErr) {
      console.warn('[Auth] Failed to sync admin custom claim:', claimErr);
    }
  }

  const now = new Date().toISOString();

  const displayName = (decodedToken.name as string | undefined) ?? email.split('@')[0];
  const photoURL = (decodedToken.picture as string | undefined) ?? '';

  let userProfile: UserProfile;

  if (!userSnap.exists) {
    userProfile = {
      uid: decodedToken.uid,
      email,
      displayName,
      photoURL,
      registrationNumber: null,
      role,
      adminRole,
      isVerified: false,
      createdAt: now,
      updatedAt: now,
    };
    await userRef.set(userProfile);
  } else {
    const existing = userSnap.data() as UserProfile;
    userProfile = {
      uid: decodedToken.uid,
      email,
      displayName: existing.displayName || displayName || '',
      photoURL: photoURL || existing.photoURL || '',
      registrationNumber: existing.registrationNumber ?? null,
      programme: existing.programme || '',
      facultyId: existing.facultyId ?? null,
      facultyName: existing.facultyName || '',
      department: existing.department || '',
      academicYear: existing.academicYear || '',
      role, // Always server-authoritative
      adminRole,
      isVerified: Boolean(existing.isVerified && existing.registrationNumber),
      createdAt: existing.createdAt || now,
      updatedAt: existing.updatedAt || now,
    };

    if (
      existing.role !== role ||
      existing.adminRole !== adminRole ||
      existing.email !== email
    ) {
      userProfile.updatedAt = now;
      await userRef.set(
        {
          email,
          displayName: userProfile.displayName,
          photoURL: userProfile.photoURL,
          role,
          adminRole,
          updatedAt: now,
        },
        { merge: true }
      );
    }
  }

  if ((options.requireAdmin || options.requiredPermission) && !isAdmin) {
    throw new HttpError(
      403,
      'Administrator privileges are required to perform this action.',
      'ADMIN_REQUIRED'
    );
  }

  if (
    options.requiredPermission &&
    !hasAdminPermission(adminRole, options.requiredPermission)
  ) {
    throw new HttpError(
      403,
      `Your administrator role (${adminRole}) does not have permission for this action.`,
      'INSUFFICIENT_ROLE_PERMISSION'
    );
  }

  if (options.requireVerifiedStudent && !isAdmin && !userProfile.isVerified) {
    throw new HttpError(
      403,
      'Please verify your VIT Registration Number before accessing attendance records.',
      'STUDENT_NOT_VERIFIED'
    );
  }

  return {
    uid: decodedToken.uid,
    email,
    displayName: userProfile.displayName || displayName,
    photoURL,
    role,
    adminRole,
    isAdmin,
    token: decodedToken,
    userProfile,
  };
}

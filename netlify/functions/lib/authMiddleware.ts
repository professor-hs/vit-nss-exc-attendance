import type { HandlerEvent } from '@netlify/functions';
import type { DecodedIdToken } from 'firebase-admin/auth';
import {
  hasAdminPermission,
  isValidAdminRole,
  type AdminPermission,
  type AdminRole,
} from '../../../shared/roles';
import type { UserProfile, UserRole } from '../../../shared/types';
import { isValidVitStudentEmail, normalizeEmail } from '../../../shared/validation';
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

/**
 * Parses server-controlled admin role mappings from:
 * 1) `ADMIN_ROLES` env var: `coord@vit.ac.in:faculty_coordinator,lead@vitstudent.ac.in:nss_admin`
 * 2) `ADMIN_ALLOWLIST` env var: comma-separated emails (granted `super_admin` by default)
 */
function getServerAdminRoleMap(): Map<string, AdminRole> {
  const roleMap = new Map<string, AdminRole>();

  const allowlistRaw = process.env.ADMIN_ALLOWLIST ?? '';
  allowlistRaw
    .split(',')
    .map((entry) => normalizeEmail(entry))
    .filter(Boolean)
    .forEach((email) => {
      roleMap.set(email, 'super_admin');
    });

  const rolesRaw = process.env.ADMIN_ROLES ?? '';
  rolesRaw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .forEach((pair) => {
      const [rawEmail, rawRole] = pair.split(':');
      const email = normalizeEmail(rawEmail ?? '');
      const candidateRole = (rawRole ?? '').trim().toLowerCase();
      if (email && isValidAdminRole(candidateRole)) {
        roleMap.set(email, candidateRole);
      }
    });

  return roleMap;
}

/**
 * Determines granular admin role strictly from trusted server-side sources:
 * 1. Firebase Auth Custom Claims (`adminRole` / `role` / `admin: true`)
 * 2. Server-controlled `ADMIN_ROLES` and `ADMIN_ALLOWLIST` environment variables
 * NEVER trusts user-editable Firestore document fields.
 */
function resolveServerAdminRole(
  decodedToken: DecodedIdToken,
  normalizedEmail: string
): AdminRole | null {
  const claimAdminRole = decodedToken.adminRole as string | undefined;
  if (isValidAdminRole(claimAdminRole)) {
    return claimAdminRole;
  }

  const serverMap = getServerAdminRoleMap();
  const mapped = serverMap.get(normalizedEmail);
  if (mapped) return mapped;

  if (decodedToken.admin === true || decodedToken.role === 'admin') {
    return 'super_admin';
  }

  return null;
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
    decodedToken = await auth.verifyIdToken(idToken, true);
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
  const adminRole = resolveServerAdminRole(decodedToken, email);
  const isAdmin = adminRole !== null;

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

  const userRef = db.collection('users').doc(decodedToken.uid);
  const userSnap = await userRef.get();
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

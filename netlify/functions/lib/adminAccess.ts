import type { DecodedIdToken } from 'firebase-admin/auth';
import { isValidAdminRole, type AdminRole } from '../../../shared/roles';
import type { AdminAccessEntry } from '../../../shared/types';
import { normalizeEmail } from '../../../shared/validation';
import { getAdminAuth, getAdminDb } from './firebaseAdmin';
import { HttpError } from './http';

const COLLECTION = 'adminAccess';
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS_CACHE_TTL_MS = 30_000;
const accessDocCache = new Map<
  string,
  { exists: boolean; data: Partial<AdminAccessDoc> | null; ts: number }
>();

interface AdminAccessDoc {
  email: string;
  displayName?: string;
  adminRole: AdminRole;
  isActive: boolean;
  createdAt?: string;
  updatedAt: string;
  updatedBy?: string;
  updatedByEmail?: string;
}

/**
 * Parses server-controlled admin role mappings from Netlify env vars:
 * 1) `ADMIN_ALLOWLIST` (comma-separated emails -> `super_admin`)
 * 2) `ADMIN_ROLES` (`email:role` pairs)
 */
export function getEnvAdminRoleMap(): Map<string, AdminRole> {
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
 * Resolves the authoritative server-side admin role for a user:
 * 1. Firestore `adminAccess/{email}` (100% locked from client reads/writes in firestore.rules)
 *    - If `isActive === false`, access is immediately revoked even if old claims exist.
 *    - If `isActive === true`, returns the stored `adminRole`.
 * 2. Server-controlled `ADMIN_ROLES` and `ADMIN_ALLOWLIST` environment variables.
 * 3. Firebase Auth custom claims (only if not explicitly revoked in `adminAccess`).
 */
export async function resolveEffectiveAdminRole(
  normalizedEmail: string,
  decodedToken?: DecodedIdToken
): Promise<AdminRole | null> {
  const db = getAdminDb();

  try {
    const cached = accessDocCache.get(normalizedEmail);
    let exists = false;
    let data: Partial<AdminAccessDoc> | null = null;
    if (cached && Date.now() - cached.ts < ACCESS_CACHE_TTL_MS) {
      exists = cached.exists;
      data = cached.data;
    } else {
      const accessSnap = await db.collection(COLLECTION).doc(normalizedEmail).get();
      exists = accessSnap.exists;
      data = accessSnap.exists ? (accessSnap.data() as Partial<AdminAccessDoc>) : null;
      accessDocCache.set(normalizedEmail, { exists, data, ts: Date.now() });
    }
    if (exists && data) {
      if (data.isActive === false) {
        return null;
      }
      if (isValidAdminRole(data.adminRole)) {
        return data.adminRole;
      }
    }
  } catch (err) {
    console.warn('[AdminAccess] Failed to inspect adminAccess doc:', err);
  }

  const envMap = getEnvAdminRoleMap();
  const envRole = envMap.get(normalizedEmail);
  if (envRole) {
    return envRole;
  }

  if (decodedToken) {
    const claimAdminRole = decodedToken.adminRole as string | undefined;
    if (isValidAdminRole(claimAdminRole)) {
      return claimAdminRole;
    }
    if (decodedToken.admin === true || decodedToken.role === 'admin') {
      return 'super_admin';
    }
  }

  return null;
}

const ROLE_SORT_ORDER: Record<AdminRole, number> = {
  super_admin: 0,
  editor: 1,
  nss_admin: 2,
  faculty_coordinator: 3,
  attendance_manager: 4,
  read_only_admin: 5,
};

/**
 * Returns the merged list of all currently active admins & editors
 * (combining server env allowlist + Settings-managed `adminAccess` records).
 */
export async function listAdminAccessEntries(): Promise<AdminAccessEntry[]> {
  const db = getAdminDb();
  const envMap = getEnvAdminRoleMap();
  const snap = await db.collection(COLLECTION).get();

  const merged = new Map<string, AdminAccessEntry>();

  // Seed with env-configured entries first
  envMap.forEach((role, email) => {
    merged.set(email, {
      email,
      displayName: '',
      adminRole: role,
      source: 'env',
      isActive: true,
    });
  });

  // Apply Firestore `adminAccess` overrides (additions, role updates, or revocations)
  snap.docs.forEach((doc) => {
    const data = doc.data() as Partial<AdminAccessDoc>;
    const email = normalizeEmail(data.email || doc.id);
    if (!email) return;

    if (data.isActive === false) {
      merged.delete(email);
      return;
    }

    if (isValidAdminRole(data.adminRole)) {
      merged.set(email, {
        email,
        displayName: data.displayName || '',
        adminRole: data.adminRole,
        source: 'managed',
        isActive: true,
        updatedAt: data.updatedAt,
        updatedByEmail: data.updatedByEmail,
      });
    }
  });

  return Array.from(merged.values()).sort((a, b) => {
    const rCmp = (ROLE_SORT_ORDER[a.adminRole] ?? 99) - (ROLE_SORT_ORDER[b.adminRole] ?? 99);
    if (rCmp !== 0) return rCmp;
    return a.email.localeCompare(b.email);
  });
}

async function syncUserAuthClaims(email: string, nextRole: AdminRole | null): Promise<void> {
  const auth = getAdminAuth();
  const db = getAdminDb();
  const now = new Date().toISOString();

  try {
    const userRecord = await auth.getUserByEmail(email);
    if (nextRole) {
      await auth.setCustomUserClaims(userRecord.uid, {
        admin: true,
        role: 'admin',
        adminRole: nextRole,
      });
      await db
        .collection('users')
        .doc(userRecord.uid)
        .set(
          {
            role: 'admin',
            adminRole: nextRole,
            updatedAt: now,
          },
          { merge: true }
        );
    } else {
      await auth.setCustomUserClaims(userRecord.uid, {
        admin: false,
        role: 'student',
        adminRole: null,
      });
      await auth.revokeRefreshTokens(userRecord.uid);
      await db
        .collection('users')
        .doc(userRecord.uid)
        .set(
          {
            role: 'student',
            adminRole: null,
            updatedAt: now,
          },
          { merge: true }
        );
    }
  } catch {
    // User may not have signed in with Firebase Auth yet; claims will sync automatically on first login.
  }
}

/**
 * Adds a new Admin/Editor or updates an existing user's role & edit access.
 */
export async function upsertAdminAccess(params: {
  email: string;
  displayName?: string;
  adminRole: AdminRole;
  performedByUid: string;
  performedByEmail: string;
}): Promise<{ entry: AdminAccessEntry; entries: AdminAccessEntry[]; isNew: boolean }> {
  const email = normalizeEmail(params.email);
  if (!email || !BASIC_EMAIL_REGEX.test(email)) {
    throw new HttpError(400, 'Please enter a valid email address.', 'INVALID_EMAIL');
  }
  if (!isValidAdminRole(params.adminRole)) {
    throw new HttpError(400, 'Selected access role is invalid.', 'INVALID_ROLE');
  }

  const actorEmail = normalizeEmail(params.performedByEmail);
  if (email === actorEmail && params.adminRole !== 'super_admin') {
    throw new HttpError(
      400,
      'You cannot downgrade your own Admin (Full Access) role to prevent accidental lockout.',
      'SELF_DEMOTION_BLOCKED'
    );
  }

  const currentEntries = await listAdminAccessEntries();
  const existingEntry = currentEntries.find((e) => e.email === email);

  if (existingEntry?.adminRole === 'super_admin' && params.adminRole !== 'super_admin') {
    const remainingSuperAdmins = currentEntries.filter(
      (e) => e.adminRole === 'super_admin' && e.email !== email
    );
    if (remainingSuperAdmins.length === 0) {
      throw new HttpError(
        400,
        'At least one Admin (Full Access) account must remain active.',
        'LAST_ADMIN_PROTECTED'
      );
    }
  }

  const db = getAdminDb();
  const now = new Date().toISOString();
  const docRef = db.collection(COLLECTION).doc(email);
  const existingSnap = await docRef.get();
  const prevDoc = existingSnap.exists ? (existingSnap.data() as Partial<AdminAccessDoc>) : null;
  const displayName =
    params.displayName !== undefined
      ? params.displayName.trim().slice(0, 100)
      : prevDoc?.displayName || '';

  const record: AdminAccessDoc = {
    email,
    displayName,
    adminRole: params.adminRole,
    isActive: true,
    createdAt: prevDoc?.createdAt ?? now,
    updatedAt: now,
    updatedBy: params.performedByUid,
    updatedByEmail: actorEmail,
  };

  await docRef.set(record, { merge: true });
  accessDocCache.set(email, { exists: true, data: record, ts: Date.now() });
  await syncUserAuthClaims(email, params.adminRole);

  const entries = await listAdminAccessEntries();
  const entry = entries.find((e) => e.email === email) ?? {
    email,
    displayName,
    adminRole: params.adminRole,
    source: 'managed',
    isActive: true,
    updatedAt: now,
    updatedByEmail: actorEmail,
  };

  return { entry, entries, isNew: !existingEntry };
}

/**
 * Revokes an Admin/Editor's access immediately and clears their Firebase custom claims.
 */
export async function removeAdminAccess(params: {
  email: string;
  performedByUid: string;
  performedByEmail: string;
}): Promise<{ entries: AdminAccessEntry[] }> {
  const email = normalizeEmail(params.email);
  if (!email) {
    throw new HttpError(400, 'Email address is required.', 'MISSING_EMAIL');
  }

  const actorEmail = normalizeEmail(params.performedByEmail);
  if (email === actorEmail) {
    throw new HttpError(
      400,
      'You cannot remove your own administrator access while signed in.',
      'SELF_REMOVAL_BLOCKED'
    );
  }

  const currentEntries = await listAdminAccessEntries();
  const target = currentEntries.find((e) => e.email === email);
  if (!target) {
    throw new HttpError(404, `No active admin or editor access found for ${email}.`, 'NOT_FOUND');
  }

  if (target.adminRole === 'super_admin') {
    const remainingSuperAdmins = currentEntries.filter(
      (e) => e.adminRole === 'super_admin' && e.email !== email
    );
    if (remainingSuperAdmins.length === 0) {
      throw new HttpError(
        400,
        'Cannot remove the last remaining Admin (Full Access) account.',
        'LAST_ADMIN_PROTECTED'
      );
    }
  }

  const db = getAdminDb();
  const now = new Date().toISOString();
  await db.collection(COLLECTION).doc(email).set(
    {
      email,
      adminRole: target.adminRole,
      isActive: false,
      updatedAt: now,
      updatedBy: params.performedByUid,
      updatedByEmail: actorEmail,
    },
    { merge: true }
  );
  accessDocCache.delete(email);

  await syncUserAuthClaims(email, null);

  const entries = await listAdminAccessEntries();
  return { entries };
}

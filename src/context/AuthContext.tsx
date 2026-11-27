import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  DEFAULT_ATTENDANCE_POLICY,
  DEFAULT_SEMESTER,
  type AdminRole,
  type AttendancePolicyConfig,
  type SemesterRecord,
  type UserProfile,
} from '@shared/types';
import { api, ApiError } from '@/lib/api';
import {
  createVitGoogleProvider,
  firebaseAuth,
  isFirebaseClientConfigured,
} from '@/lib/firebase';

export const VIT_DOMAIN_ERROR_MESSAGE =
  'Access restricted. Please sign in using your official @vitstudent.ac.in or @vit.ac.in email ID.';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  policy: AttendancePolicyConfig;
  semesters: SemesterRecord[];
  isAdmin: boolean;
  adminRole: AdminRole | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  isConfigured: boolean;
  signInWithVitGoogle: () => Promise<void>;
  refreshSession: () => Promise<void>;
  updateLocalProfile: (profile: UserProfile) => void;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [policy, setPolicy] = useState<AttendancePolicyConfig>(DEFAULT_ATTENDANCE_POLICY);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([DEFAULT_SEMESTER]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState<AdminRole | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncServerSession = useCallback(async (user: FirebaseUser | null) => {
    if (!user) {
      setFirebaseUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAdminRole(null);
      setLoading(false);
      return;
    }

    try {
      setFirebaseUser(user);
      const session = await api.getSession();
      setProfile(session.user);
      setPolicy(session.policy);
      setSemesters(session.semesters?.length ? session.semesters : [DEFAULT_SEMESTER]);
      setIsAdmin(session.isAdmin);
      setAdminRole(session.adminRole ?? null);
      setAuthError(null);
    } catch (err) {
      console.error('[AuthContext] Server session verification failed:', err);
      const isForbidden =
        err instanceof ApiError && (err.status === 403 || err.code === 'INVALID_EMAIL_DOMAIN');

      if (isForbidden) {
        setAuthError(
          err instanceof ApiError && err.code === 'INVALID_EMAIL_DOMAIN'
            ? VIT_DOMAIN_ERROR_MESSAGE
            : err instanceof Error
              ? err.message
              : VIT_DOMAIN_ERROR_MESSAGE
        );
        if (firebaseAuth) {
          await signOut(firebaseAuth);
        }
      } else {
        setAuthError(
          err instanceof Error
            ? err.message
            : 'Unable to verify your session with the server. Please try again.'
        );
      }

      setFirebaseUser(null);
      setProfile(null);
      setIsAdmin(false);
      setAdminRole(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseClientConfigured || !firebaseAuth) {
      setLoading(false);
      return;
    }

    getRedirectResult(firebaseAuth).catch((err) => {
      console.error('[AuthContext] Redirect sign-in error:', err);
      setAuthError('Google sign-in could not be completed. Please try again.');
    });

    const unsubscribe = onAuthStateChanged(firebaseAuth, (user) => {
      void syncServerSession(user);
    });

    return () => unsubscribe();
  }, [syncServerSession]);

  const signInWithVitGoogle = useCallback(async () => {
    if (!firebaseAuth || !isFirebaseClientConfigured) {
      setAuthError(
        'Firebase authentication is not configured yet. Please add your Firebase environment variables (see README.md).'
      );
      return;
    }

    setSigningIn(true);
    setAuthError(null);

    try {
      const provider = createVitGoogleProvider();
      await signInWithPopup(firebaseAuth, provider);
    } catch (err: unknown) {
      const errorCode =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: string }).code)
          : '';

      if (errorCode === 'auth/popup-blocked') {
        const provider = createVitGoogleProvider();
        await signInWithRedirect(firebaseAuth, provider);
        return;
      }

      if (errorCode === 'auth/popup-closed-by-user' || errorCode === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (errorCode === 'auth/unauthorized-domain') {
        setAuthError(
          'This domain is not yet authorized in Firebase Authentication settings. Add it under Firebase Console → Authentication → Settings → Authorized domains.'
        );
      } else {
        setAuthError('Google sign-in failed. Please try again using your VIT Google account.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    if (!firebaseAuth?.currentUser) return;
    await firebaseAuth.currentUser.getIdToken(true);
    await syncServerSession(firebaseAuth.currentUser);
  }, [syncServerSession]);

  const updateLocalProfile = useCallback((nextProfile: UserProfile) => {
    setProfile(nextProfile);
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    if (firebaseAuth) {
      await signOut(firebaseAuth);
    }
    setFirebaseUser(null);
    setProfile(null);
    setIsAdmin(false);
    setAdminRole(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        policy,
        semesters,
        isAdmin,
        adminRole,
        loading,
        signingIn,
        authError,
        isConfigured: isFirebaseClientConfigured,
        signInWithVitGoogle,
        refreshSession,
        updateLocalProfile,
        logout,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return ctx;
}

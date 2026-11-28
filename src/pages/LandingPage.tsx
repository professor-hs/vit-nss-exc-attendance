import { Link, Navigate } from 'react-router-dom';
import { AlertBanner } from '@/components/common/AlertBanner';
import { GoogleMark, IconSpinner } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { useAuth } from '@/context/AuthContext';
import { usePageSeo } from '@/lib/seo';

export function LandingPage() {
  const {
    firebaseUser,
    profile,
    isAdmin,
    loading,
    signingIn,
    authError,
    isConfigured,
    signInWithVitGoogle,
    clearAuthError,
  } = useAuth();

  usePageSeo({
    title: 'NSS EXC Attendance Management System | Service to the Society',
    description:
      'Access your NSS attendance records and track your EXC credit hours through one convenient platform.',
    canonicalPath: '/',
  });

  if (loading) {
    return <LoadingScreen message="Checking session…" />;
  }

  if (firebaseUser && profile) {
    if (isAdmin && !profile.isVerified) {
      return <Navigate to="/admin" replace />;
    }
    if (!profile.isVerified) {
      return <Navigate to="/verify" replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return (
    <PublicLayout
      headerAction={
        <button
          type="button"
          onClick={() => void signInWithVitGoogle()}
          disabled={signingIn || !isConfigured}
          className="btn-primary px-4 py-2 text-xs"
        >
          {signingIn ? 'Signing in…' : 'Student Login'}
        </button>
      }
    >
      <section className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 py-14 sm:px-6 sm:py-24 lg:px-8">
        <div className="card-padded w-full max-w-lg p-7 sm:p-10">
          <div className="text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Service to the Society
            </p>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
              NSS EXC Attendance Management System
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              Access your NSS attendance records and track your EXC credit hours through one
              convenient platform.
            </p>
          </div>

          {(!isConfigured || authError) && (
            <div className="mt-6 space-y-3 text-left">
              {!isConfigured && (
                <AlertBanner
                  variant="warning"
                  title="Authentication Configuration Pending"
                  message="Configure Firebase client environment variables to activate Google sign-in."
                />
              )}
              {authError && (
                <AlertBanner
                  variant="error"
                  title="Sign-In Restricted"
                  message={authError}
                  onDismiss={clearAuthError}
                />
              )}
            </div>
          )}

          <div className="mt-8 space-y-3">
            <button
              type="button"
              onClick={() => void signInWithVitGoogle()}
              disabled={signingIn || !isConfigured}
              className="btn-primary w-full px-5 py-3 text-sm font-medium"
            >
              {signingIn ? (
                <>
                  <IconSpinner className="h-4 w-4" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
                    <GoogleMark className="h-3.5 w-3.5" />
                  </span>
                  <span>Student Login</span>
                </>
              )}
            </button>

            <Link
              to="/admin/login"
              className="btn-secondary w-full px-5 py-3 text-sm font-medium"
            >
              Administrator Login
            </Link>
          </div>

          <p className="mt-6 border-t border-line pt-5 text-center text-xs leading-relaxed text-subtle">
            Sign in with your authorized institutional Google account to view your semester-wise
            NSS attendance and EXC credit hours.
          </p>
        </div>
      </section>
    </PublicLayout>
  );
}

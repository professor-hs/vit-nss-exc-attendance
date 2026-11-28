import { Link, Navigate } from 'react-router-dom';
import { AlertBanner } from '@/components/common/AlertBanner';
import { BrandLogo } from '@/components/common/BrandLogo';
import { GoogleMark, IconSpinner } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { useAuth } from '@/context/AuthContext';
import { usePageSeo } from '@/lib/seo';

export function AdminLoginPage() {
  usePageSeo({
    title: 'Administrator Sign In | VIT NSS EXC Attendance',
    description: 'Restricted sign-in portal for authorized VIT NSS administrators and coordinators.',
    canonicalPath: '/admin/login',
    noIndex: true,
  });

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
    logout,
  } = useAuth();

  if (loading) {
    return <LoadingScreen message="Checking administrator session…" />;
  }

  if (firebaseUser && profile && isAdmin) {
    return <Navigate to="/admin" replace />;
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <BrandLogo size="sm" subtitle="VIT Vellore · Administrator Access" />
          </Link>
          <Link to="/" className="text-xs font-medium text-muted hover:text-ink">
            ← Back to Overview
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 items-center justify-center px-4 py-16">
        <div className="card-padded w-full p-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Authorized Personnel Only
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink">
            Administrator Sign In
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-subtle">
            Sign in with your authorized NSS coordinator, board member, or faculty Google account.
            Permissions are verified strictly on the server via role allowlists and Firebase custom
            claims.
          </p>

          <div className="mt-6 space-y-4">
            {!isConfigured && (
              <AlertBanner
                variant="warning"
                title="Firebase Configuration Required"
                message="Configure VITE_FIREBASE_* and server-side ADMIN_ALLOWLIST / ADMIN_ROLES variables before signing in."
              />
            )}

            {authError && (
              <AlertBanner
                variant="error"
                title="Authentication Error"
                message={authError}
                onDismiss={clearAuthError}
              />
            )}

            {firebaseUser && profile && !isAdmin && (
              <div className="space-y-3 rounded-lg border border-danger-border bg-danger-bg p-4 text-xs text-danger">
                <p className="font-semibold">Account Not Authorized for Administration</p>
                <p>
                  You are signed in as <span className="font-mono">{profile.email}</span>, which
                  does not hold an NSS administrator role.
                </p>
                <div className="flex gap-2 pt-1">
                  <Link to="/dashboard" className="btn-secondary px-3 py-1.5 text-xs">
                    Student Portal
                  </Link>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    Switch Account
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithVitGoogle()}
              disabled={signingIn || !isConfigured}
              className="btn-primary w-full py-3 text-sm font-medium"
            >
              {signingIn ? (
                <>
                  <IconSpinner className="h-4 w-4" />
                  <span>Verifying credentials…</span>
                </>
              ) : (
                <>
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
                    <GoogleMark className="h-3.5 w-3.5" />
                  </span>
                  <span>Sign in with Authorized Google Account</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-6 border-t border-line pt-5 text-xs leading-relaxed text-subtle">
            <p className="font-medium text-ink">Supported Access Levels</p>
            <p className="mt-1">
              Admin (Full Access) · Editor (Edit Access) · Faculty Coordinator · Attendance Manager
              · Viewer (Read-Only)
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

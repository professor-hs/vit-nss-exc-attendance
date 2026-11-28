import React from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { hasAdminPermission, type AdminPermission } from '@shared/roles';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { useAuth } from '@/context/AuthContext';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen message="Verifying institutional authentication session…" />;
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

export function RequireVerifiedStudent({ children }: { children: React.ReactNode }) {
  const { firebaseUser, profile, isAdmin, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen message="Loading student attendance portal…" />;
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/" state={{ from: location }} replace />;
  }

  if (!profile.isVerified) {
    if (isAdmin) {
      return <Navigate to="/admin" replace />;
    }
    return <Navigate to="/verify" replace />;
  }

  return <>{children}</>;
}

export function RequireAdmin({
  children,
  permission,
}: {
  children: React.ReactNode;
  permission?: AdminPermission;
}) {
  const { firebaseUser, profile, isAdmin, adminRole, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingScreen message="Validating administrator authorization…" />;
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="card-padded max-w-md text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-danger">
            Unauthorized Access
          </p>
          <h1 className="mt-2 text-lg font-semibold text-ink">
            Administrator Access Required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-subtle">
            Your account ({profile.email}) does not have NSS administrator privileges. All admin
            roles are enforced strictly on the server.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Link to="/dashboard" className="btn-primary">
              Go to Student Portal
            </Link>
            <button type="button" onClick={() => void logout()} className="btn-secondary">
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (permission && !hasAdminPermission(adminRole, permission)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
        <div className="card-padded max-w-md text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-warning">
            Role Restriction
          </p>
          <h1 className="mt-2 text-lg font-semibold text-ink">Insufficient Role Permissions</h1>
          <p className="mt-2 text-sm leading-relaxed text-subtle">
            Your assigned administrator role does not permit access to this module.
          </p>
          <div className="mt-6 flex justify-center">
            <Link to="/admin" className="btn-primary">
              Return to Admin Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

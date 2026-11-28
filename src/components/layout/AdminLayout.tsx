import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ADMIN_ROLE_LABELS, hasAdminPermission, type AdminPermission } from '@shared/roles';
import { preloadAdminRoute, preloadCoreAdminRoutes } from '@/lib/routePreload';
import { usePageSeo } from '@/lib/seo';
import { BrandLogo } from '@/components/common/BrandLogo';
import { IconClose, IconLogout, IconMenu } from '@/components/common/Icons';
import { useAuth } from '@/context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
  permission?: AdminPermission;
}

const navItems: NavItem[] = [
  { to: '/admin', label: 'Dashboard', end: true, permission: 'view_dashboard' },
  { to: '/admin/events', label: 'Events Management', permission: 'view_dashboard' },
  { to: '/admin/attendance-upload', label: 'Attendance Management', permission: 'upload_attendance' },
  { to: '/admin/students', label: 'Student Records', permission: 'view_students' },
  { to: '/admin/roster', label: 'Faculties & Roster', permission: 'import_roster' },
  { to: '/admin/semesters', label: 'Semester Management', permission: 'manage_semesters' },
  { to: '/admin/reports', label: 'Reports & Analytics', permission: 'export_reports' },
  { to: '/admin/audit-logs', label: 'Audit Logs', permission: 'view_audit_logs' },
  { to: '/admin/settings', label: 'Settings', permission: 'manage_settings' },
];

export function AdminLayout({ children }: { children: React.ReactNode }) {
  const { profile, adminRole, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  usePageSeo({
    title: 'NSS Admin Portal | VIT NSS EXC Attendance',
    description: 'Authorized administration workspace for VIT NSS EXC attendance management.',
    canonicalPath: location.pathname || '/admin',
    noIndex: true,
  });

  // Quietly preload admin page bundles right after first paint so sidebar navigation is instant
  useEffect(() => {
    const timer = window.setTimeout(() => {
      preloadCoreAdminRoutes();
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  const visibleNavItems = navItems.filter(
    (item) => !item.permission || hasAdminPermission(adminRole, item.permission)
  );

  const roleLabel = adminRole ? ADMIN_ROLE_LABELS[adminRole] : 'Administrator';

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex-1 space-y-0.5 px-3 py-4" aria-label="Administrator navigation">
      {visibleNavItems.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={onNavigate}
          onMouseEnter={() => preloadAdminRoute(item.to)}
          onFocus={() => preloadAdminRoute(item.to)}
          className={({ isActive }) =>
            `block rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-sage text-forest-dark'
                : 'text-muted hover:bg-canvas hover:text-ink'
            }`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-canvas">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-surface lg:flex">
        <div className="border-b border-line px-4 py-4">
          <BrandLogo size="sm" subtitle="NSS Administration" />
        </div>

        {renderNavLinks()}

        <div className="space-y-2 border-t border-line p-3">
          {profile?.isVerified && (
            <Link
              to="/dashboard"
              className="block rounded-lg px-3 py-2 text-xs font-medium text-muted transition-colors hover:bg-canvas hover:text-ink"
            >
              Switch to Student Portal →
            </Link>
          )}
          <div className="rounded-lg border border-line bg-canvas px-3 py-2.5">
            <p className="truncate text-xs font-semibold text-ink">
              {profile?.displayName || 'NSS Administrator'}
            </p>
            <p className="truncate text-[11px] text-subtle">{profile?.email}</p>
            <span className="mt-1.5 inline-block rounded bg-sage px-2 py-0.5 text-[11px] font-medium text-forest-dark">
              {roleLabel}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors hover:bg-danger-bg hover:text-danger"
          >
            <IconLogout className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/35"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-elevated">
            <div className="flex items-center justify-between border-b border-line px-4 py-4">
              <BrandLogo size="sm" subtitle="NSS Administration" />
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1.5 text-subtle hover:bg-canvas hover:text-ink"
                aria-label="Close navigation menu"
              >
                <IconClose className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(() => setSidebarOpen(false))}
            <div className="border-t border-line p-3">
              <button
                type="button"
                onClick={() => void logout()}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-danger-bg hover:text-danger"
              >
                <IconLogout className="h-4 w-4" />
                <span>Logout</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-line p-2 text-ink hover:bg-canvas lg:hidden"
              aria-label="Open navigation menu"
            >
              <IconMenu className="h-4 w-4" />
            </button>
            <div>
              <p className="text-xs font-medium text-subtle">
                Vellore Institute of Technology · NSS EXC
              </p>
              <p className="text-sm font-semibold text-ink">Service to the Society</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden rounded-md border border-sage-border bg-sage px-2.5 py-1 text-xs font-medium text-forest-dark sm:inline-flex">
              {roleLabel}
            </span>
            <button
              type="button"
              onClick={() => void logout()}
              className="btn-secondary px-3 py-1.5 text-xs lg:hidden"
            >
              Logout
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}

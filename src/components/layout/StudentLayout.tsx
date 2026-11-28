import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';
import { IconLogout } from '@/components/common/Icons';
import { useAuth } from '@/context/AuthContext';

export function StudentLayout({ children }: { children: React.ReactNode }) {
  const { profile, isAdmin, logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/dashboard" className="min-w-0 focus-visible:outline-none">
            <BrandLogo size="sm" subtitle="Student Portal" />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {isAdmin && (
              <Link
                to="/admin"
                className="rounded-lg border border-sage-border bg-sage px-3 py-1.5 text-xs font-medium text-forest-dark transition-colors hover:bg-sage-border/50"
              >
                Admin Portal
              </Link>
            )}

            {profile && (
              <div className="hidden items-center gap-2.5 rounded-lg border border-line bg-canvas px-3 py-1.5 md:flex">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-forest text-xs font-semibold text-white">
                  {(profile.displayName || 'S').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 text-left leading-tight">
                  <p className="max-w-[160px] truncate text-xs font-medium text-ink">
                    {profile.displayName || 'NSS Student'}
                  </p>
                  <p className="max-w-[160px] truncate font-mono text-[11px] text-subtle">
                    {profile.registrationNumber || profile.email}
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void logout()}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <IconLogout className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-center text-xs text-subtle sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <div>
            <span className="font-medium text-ink">National Service Scheme</span> · NSS EXC ·
            &ldquo;Not Me, But You&rdquo;
          </div>
          <div className="flex items-center gap-5">
            <Link to="/terms" className="hover:text-ink">
              Terms and Conditions
            </Link>
            <Link to="/privacy" className="hover:text-ink">
              Privacy Policy
            </Link>
            <Link to="/disclaimer" className="hover:text-ink">
              Disclaimer
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

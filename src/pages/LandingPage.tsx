import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertBanner } from '@/components/common/AlertBanner';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ConsentBanner } from '@/components/common/ConsentBanner';
import {
  GoogleMark,
  IconClose,
  IconMenu,
  IconSpinner,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { PublicFooter } from '@/components/layout/PublicLayout';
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

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  usePageSeo({
    title: 'NSS EXC Attendance Management System | Service to the Society',
    description:
      'Track National Service Scheme (NSS) participation, EXC credit hours, event history, and semester-wise attendance records through one unified portal.',
    canonicalPath: '/',
  });

  if (loading) {
    return <LoadingScreen message="Checking institutional session…" />;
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
    <div className="flex min-h-screen flex-col bg-canvas text-ink">
      <a
        href="#overview"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-forest focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Minimal Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <a href="#overview" className="min-w-0 focus-visible:outline-none">
            <BrandLogo size="sm" subtitle="National Service Scheme" />
          </a>

          <nav className="hidden items-center gap-6 text-sm text-muted md:flex" aria-label="Main">
            <a href="#how-it-works" className="transition-colors hover:text-ink">
              How it works
            </a>
            <Link to="/about" className="transition-colors hover:text-ink">
              About Us
            </Link>
            <Link to="/contact" className="transition-colors hover:text-ink">
              Contact Us
            </Link>
            <Link to="/admin/login" className="transition-colors hover:text-ink">
              Administrator portal
            </Link>
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <button
              type="button"
              onClick={() => void signInWithVitGoogle()}
              disabled={signingIn || !isConfigured}
              className="btn-primary px-4 py-2 text-xs"
            >
              {signingIn ? 'Signing in…' : 'Sign in'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="rounded-lg border border-line p-2 text-ink md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <IconClose className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-4 py-4 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col space-y-2.5 text-sm text-muted">
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                How it works
              </a>
              <Link
                to="/about"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                About Us
              </Link>
              <Link
                to="/contact"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Contact Us
              </Link>
              <Link
                to="/privacy"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Privacy Policy
              </Link>
              <Link
                to="/terms"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Terms and Conditions
              </Link>
              <Link
                to="/disclaimer"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Disclaimer
              </Link>
              <Link
                to="/admin/login"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Administrator portal
              </Link>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signInWithVitGoogle();
                }}
                disabled={signingIn || !isConfigured}
                className="btn-primary mt-2 w-full text-xs"
              >
                Student Sign In
              </button>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="overview" className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Service to the Society · National Service Scheme
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight text-ink sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
              Your NSS journey.
              <br />
              Clearly recorded.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              Track your NSS participation, monitor EXC credit hours, and access your attendance
              records through one unified platform.
            </p>

            {/* Auth Feedback Banners */}
            <div className="mx-auto mt-6 max-w-lg space-y-3 text-left">
              {!isConfigured && (
                <AlertBanner
                  variant="warning"
                  title="Firebase Configuration Pending"
                  message="Add VITE_FIREBASE_* environment variables (see .env.example and README.md) to activate live Google OAuth sign-in."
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

            {/* Primary & Secondary Actions */}
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => void signInWithVitGoogle()}
                disabled={signingIn || !isConfigured}
                className="btn-primary w-full px-6 py-3 text-sm font-medium sm:w-auto"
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
                    <span>Student Sign In</span>
                  </>
                )}
              </button>

              <Link
                to="/admin/login"
                className="btn-secondary w-full px-6 py-3 text-sm font-medium sm:w-auto"
              >
                Administrator Access
              </Link>
            </div>

            <p className="mt-4 text-xs text-subtle">
              Authenticate exclusively with verified institutional Google accounts.
            </p>
          </div>
        </section>

        {/* How the Platform Works */}
        <section id="how-it-works" className="border-t border-line bg-surface py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                How It Works
              </p>
              <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink">
                Verified from sign-in to credit hours.
              </h2>
            </div>

            <div className="mt-12 divide-y divide-line border-y border-line">
              {[
                {
                  step: '01',
                  title: 'Sign in with Institutional Google OAuth',
                  desc: 'Authenticate using Firebase Google OAuth restricted strictly to verified institutional student and faculty email addresses.',
                },
                {
                  step: '02',
                  title: 'Enter Registration Number',
                  desc: 'Enter your registration number (or check any fellow NSS student’s registration number) against the official NSS student roster to view EXC credit hours and attendance.',
                },
                {
                  step: '03',
                  title: 'Official Event Attendance Upload',
                  desc: 'NSS coordinators and attendance managers record participation manually or via validated bulk Excel (.xlsx) uploads with deterministic duplicate prevention.',
                },
                {
                  step: '04',
                  title: 'Live EXC Credit-Hour Tracking',
                  desc: 'Your semester summary automatically sums the official EXC credit hours from every attended NSS event alongside your searchable participation history.',
                },
              ].map((item) => (
                <div
                  key={item.step}
                  className="grid grid-cols-1 gap-4 py-7 sm:grid-cols-12 sm:items-baseline"
                >
                  <span className="font-mono text-xs font-semibold text-forest sm:col-span-2">
                    STEP {item.step}
                  </span>
                  <h3 className="text-base font-semibold text-ink sm:col-span-4">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted sm:col-span-6">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Student Portal & Administrative Management Editorial Sections */}
        <section id="student-portal" className="border-t border-line bg-canvas py-20">
          <div className="mx-auto max-w-6xl space-y-16 px-4 sm:px-6 lg:px-8">
            {/* Student Attendance & EXC Credit-Hour Monitoring */}
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                  For NSS Students
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink">
                  Student attendance &amp; EXC credit-hour monitoring.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Every student receives a clean, semester-scoped dashboard showing verified
                  participation records. Credit hours are read directly from authoritative event
                  records and preserved as historical snapshots.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
                <div className="card-padded">
                  <h3 className="text-sm font-semibold text-ink">Semester-Wise Isolation</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Switch cleanly between current and past academic semesters without mixing
                    attendance calculations or losing historical records.
                  </p>
                </div>
                <div className="card-padded">
                  <h3 className="text-sm font-semibold text-ink">Direct Credit-Hour Total</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Every attended NSS event adds its official EXC credit hours directly to your
                    cumulative semester total — clear, exact, and verifiable.
                  </p>
                </div>
                <div className="card-padded">
                  <h3 className="text-sm font-semibold text-ink">Searchable Event History</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Filter attendance by event name, category, date order, and semester with fast
                    cursor-based pagination on desktop and mobile.
                  </p>
                </div>
                <div className="card-padded">
                  <h3 className="text-sm font-semibold text-ink">Institutional Access</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Protected by Google OAuth restricted to verified institutional accounts,
                    letting you look up NSS EXC hours by registration number.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Portal Information & Support Quick Links */}
        <section className="border-t border-line bg-surface py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Link
                to="/about"
                className="card-padded group block transition-colors hover:border-forest/40"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-forest">
                  About the System
                </p>
                <h2 className="mt-2 text-base font-semibold text-ink group-hover:text-forest-dark">
                  About Us &amp; Portal Purpose
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Learn how NSS EXC credit hours, event histories, and semester-wise records are
                  organized for students and coordinators.
                </p>
              </Link>

              <Link
                to="/contact"
                className="card-padded group block transition-colors hover:border-forest/40"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-forest">
                  Support &amp; Queries
                </p>
                <h2 className="mt-2 text-base font-semibold text-ink group-hover:text-forest-dark">
                  Contact Us
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Reach the NSS coordination desk via email, Instagram, or phone for roster updates
                  and attendance verification queries.
                </p>
              </Link>

              <Link
                to="/disclaimer"
                className="card-padded group block transition-colors hover:border-forest/40"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-forest">
                  Policies &amp; Transparency
                </p>
                <h2 className="mt-2 text-base font-semibold text-ink group-hover:text-forest-dark">
                  Privacy, Terms &amp; Disclaimer
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  Review how institutional authentication, attendance records, credit-hour
                  verification, and website disclaimers work.
                </p>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
      <ConsentBanner />
    </div>
  );
}

import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertBanner } from '@/components/common/AlertBanner';
import { BrandLogo } from '@/components/common/BrandLogo';
import { ConsentBanner } from '@/components/common/ConsentBanner';
import {
  GoogleMark,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconMenu,
  IconSpinner,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { PublicFooter } from '@/components/layout/PublicLayout';
import { useAuth } from '@/context/AuthContext';
import { usePageSeo } from '@/lib/seo';

const FAQ_ITEMS = [
  {
    q: 'Which Google account should students use to sign in?',
    a: 'Sign in with your verified institutional Google account ending in @vitstudent.ac.in or @vit.ac.in. Personal Gmail accounts and external domains are rejected on both client and server.',
  },
  {
    q: 'What if an NSS event I attended is missing from my dashboard?',
    a: 'Attendance is uploaded by authorized NSS coordinators and attendance managers after each event. If an entry is missing after an event is marked Completed, contact your NSS Student coordinator with your registration number and event date.',
  },
];

const PREVIEW_ROWS = [
  {
    name: 'Blood Donation Camp',
    date: '14-12-2026',
    category: 'Blood Donation',
    hours: '3',
    status: 'Present',
  },
  {
    name: 'NSS Awareness Rally',
    date: '18-12-2026',
    category: 'Awareness Rally',
    hours: '2',
    status: 'Present',
  },
  {
    name: 'Community Cleanliness Drive',
    date: '22-12-2026',
    category: 'Community Service',
    hours: '4',
    status: 'Present',
  },
];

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
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  usePageSeo({
    title: 'VIT NSS EXC Attendance Management System | Service to the Society',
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
            <BrandLogo size="sm" subtitle="VIT Vellore" />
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
              Authenticate exclusively with verified{' '}
              <code className="font-mono text-ink">@vitstudent.ac.in</code> or{' '}
              <code className="font-mono text-ink">@vit.ac.in</code> Google accounts.
            </p>
          </div>

          {/* Product-Focused Student Dashboard Preview */}
          <div className="mt-14">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-elevated">
              {/* Preview Window Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-canvas px-5 py-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-forest" />
                  <span className="font-medium text-ink">Student Dashboard</span>
                  <span className="text-subtle">· Fall Semester 2026–27</span>
                </div>
                <span className="rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-subtle">
                  Illustrative interface preview — live data loads after sign-in
                </span>
              </div>

              {/* Preview Body */}
              <div className="space-y-6 p-6 sm:p-8">
                <div className="flex flex-col justify-between gap-3 border-b border-line pb-5 sm:flex-row sm:items-end">
                  <div>
                    <p className="text-xs font-medium text-subtle">Verified Student Record</p>
                    <p className="mt-1 text-xl font-semibold tracking-tight text-ink">
                      Student Attendance Overview
                    </p>
                    <p className="mt-0.5 text-xs text-subtle">
                      Registration Number:{' '}
                      <span className="font-mono text-ink">23MID0000 (Sample)</span> · Semester:
                      Fall Semester 2026–27
                    </p>
                  </div>
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-sage-border bg-sage px-2.5 py-1 text-xs font-medium text-forest-dark">
                    <IconCheck className="h-3.5 w-3.5 text-forest" />
                    Roster Verified
                  </span>
                </div>

                {/* 4 Metric Tiles */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">EXC Credit Hours</p>
                    <p className="mt-2 text-2xl font-semibold text-forest">
                      9 <span className="text-base font-medium text-subtle">/ 12 hrs</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">Events Attended</p>
                    <p className="mt-2 text-2xl font-semibold text-forest">
                      3 <span className="text-base font-medium text-subtle">/ 4</span>
                    </p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">Published Events</p>
                    <p className="mt-2 text-2xl font-semibold text-ink">4</p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">Assigned NSS Faculty</p>
                    <p className="mt-2 truncate text-lg font-semibold text-ink">Faculty 1</p>
                  </div>
                </div>

                {/* Credit Hours Summary */}
                <div className="rounded-xl border border-line bg-canvas/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink">EXC Credit Hours Earned / Total</span>
                    <span className="font-semibold text-forest">
                      9 / 12 hrs across 3 of 4 published events
                    </span>
                  </div>
                </div>

                {/* Sample History Table */}
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="min-w-full divide-y divide-line text-left text-xs">
                    <thead className="bg-canvas text-subtle">
                      <tr>
                        <th className="px-4 py-3 font-medium">Event Name</th>
                        <th className="px-4 py-3 font-medium">Date</th>
                        <th className="hidden px-4 py-3 font-medium sm:table-cell">Category</th>
                        <th className="px-4 py-3 text-right font-medium">Credit Hours</th>
                        <th className="px-4 py-3 text-right font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {PREVIEW_ROWS.map((row) => (
                        <tr key={row.name}>
                          <td className="px-4 py-3 font-medium text-ink">{row.name}</td>
                          <td className="px-4 py-3 text-muted">{row.date}</td>
                          <td className="hidden px-4 py-3 text-muted sm:table-cell">
                            {row.category}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-ink">
                            {row.hours} hrs
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="inline-flex items-center gap-1 rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                              <IconCheck className="h-3 w-3 text-forest" />
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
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
                  title: 'Sign in with VIT Google OAuth',
                  desc: 'Authenticate using Firebase Google OAuth restricted strictly to verified @vitstudent.ac.in and @vit.ac.in email addresses.',
                },
                {
                  step: '02',
                  title: 'Enter VIT Registration Number',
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
                  For VIT Students
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink">
                  Student attendance &amp; EXC credit-hour monitoring.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  Every student receives a private, semester-scoped dashboard showing only their
                  own verified participation records. Credit hours are read directly from
                  authoritative event records and preserved as historical snapshots.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
                <div className="card-padded">
                  <h3 className="text-sm font-semibold text-ink">Semester-Wise Isolation</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Switch cleanly between Fall Semester 2026–27 and future academic semesters
                    without mixing attendance calculations or losing past records.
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
                  <h3 className="text-sm font-semibold text-ink">VIT Institutional Access</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Protected by Google OAuth restricted to verified @vitstudent.ac.in and
                    @vit.ac.in accounts, letting you look up NSS EXC hours by registration number.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="border-t border-line bg-surface py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <h2 className="text-3xl font-semibold tracking-tight text-ink">
              Frequently asked questions
            </h2>

            <div className="mt-8 divide-y divide-line border-y border-line">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 py-5 text-left text-sm font-semibold text-ink hover:text-forest"
                    >
                      <span>{item.q}</span>
                      <IconChevronDown
                        className={`h-4 w-4 shrink-0 text-subtle transition-transform ${
                          isOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 text-sm leading-relaxed text-muted">{item.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
        {/* Portal Information & Support Quick Links */}
        <section className="border-t border-line bg-canvas py-16">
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

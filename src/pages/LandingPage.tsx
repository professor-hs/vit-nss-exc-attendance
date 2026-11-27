import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AlertBanner } from '@/components/common/AlertBanner';
import { BrandLogo } from '@/components/common/BrandLogo';
import {
  GoogleMark,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconMenu,
  IconSpinner,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { useAuth } from '@/context/AuthContext';

const FAQ_ITEMS = [
  {
    q: 'Which Google account should students use to sign in?',
    a: 'Students must sign in with their verified institutional Google account ending in @vitstudent.ac.in. Personal Gmail accounts and external domains are rejected on both client and server.',
  },
  {
    q: 'Why am I asked for my VIT Registration Number on first sign-in?',
    a: 'Your registration number is verified against the official NSS student roster imported by administrators and matched to your authenticated VIT email. Once linked, it cannot be changed by a student independently, preventing unauthorized access to other students’ records.',
  },
  {
    q: 'How is my EXC attendance percentage calculated?',
    a: 'Attendance percentage is calculated dynamically from Firestore records as (Events Attended / Published Eligible Events for the selected semester) × 100. If no eligible events have been published yet, 0% is displayed with an explanation.',
  },
  {
    q: 'What if an NSS event I attended is missing from my dashboard?',
    a: 'Attendance is uploaded by authorized NSS coordinators and attendance managers after each event. If an entry is missing after an event is marked Completed, contact your NSS coordinator with your registration number and event date.',
  },
  {
    q: 'Can students view previous semesters’ NSS attendance?',
    a: 'Yes. Every event and attendance record is bound to an academic semester (starting with Fall Semester 2026–27). Use the semester selector on your dashboard to review current or archived semesters.',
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
      {/* Minimal Sticky Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:px-8">
          <a href="#overview" className="min-w-0 focus-visible:outline-none">
            <BrandLogo size="sm" subtitle="VIT Vellore · Fall 2026–27" />
          </a>

          <nav className="hidden items-center gap-7 text-sm text-muted md:flex" aria-label="Main">
            <a href="#overview" className="transition-colors hover:text-ink">
              Overview
            </a>
            <a href="#how-it-works" className="transition-colors hover:text-ink">
              How it works
            </a>
            <a href="#student-portal" className="transition-colors hover:text-ink">
              Student portal
            </a>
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
          >
            {mobileMenuOpen ? <IconClose className="h-4 w-4" /> : <IconMenu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-line bg-surface px-4 py-4 md:hidden">
            <div className="flex flex-col space-y-3 text-sm text-muted">
              <a
                href="#overview"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Overview
              </a>
              <a
                href="#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                How it works
              </a>
              <a
                href="#student-portal"
                onClick={() => setMobileMenuOpen(false)}
                className="py-1 hover:text-ink"
              >
                Student portal
              </a>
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
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section id="overview" className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Service to the Society · Fall Semester 2026–27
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
              Students authenticate exclusively with verified{' '}
              <code className="font-mono text-ink">@vitstudent.ac.in</code> Google accounts.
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
                    <p className="text-xs text-subtle">Total Eligible Events</p>
                    <p className="mt-2 text-2xl font-semibold text-ink">4</p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">Events Attended</p>
                    <p className="mt-2 text-2xl font-semibold text-forest">3</p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">EXC Credit Hours</p>
                    <p className="mt-2 text-2xl font-semibold text-ink">9</p>
                  </div>
                  <div className="rounded-xl border border-line bg-canvas/60 p-4">
                    <p className="text-xs text-subtle">Attendance Percentage</p>
                    <p className="mt-2 text-2xl font-semibold text-forest">75%</p>
                  </div>
                </div>

                {/* Attendance Progress Visualization */}
                <div className="rounded-xl border border-line bg-canvas/50 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-ink">Semester Attendance Progress</span>
                    <span className="text-subtle">3 of 4 eligible published events (75%)</span>
                  </div>
                  <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-line">
                    <div className="h-full w-3/4 rounded-full bg-forest" />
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
                  desc: 'Students authenticate using Firebase Google OAuth restricted strictly to verified @vitstudent.ac.in email addresses.',
                },
                {
                  step: '02',
                  title: 'Verify Registration Number Once',
                  desc: 'On first login, your registration number is matched on the server against the official NSS student roster and permanently linked to your account.',
                },
                {
                  step: '03',
                  title: 'Official Event Attendance Upload',
                  desc: 'NSS coordinators and attendance managers record participation manually or via validated bulk Excel (.xlsx) uploads with deterministic duplicate prevention.',
                },
                {
                  step: '04',
                  title: 'Live EXC Credit & Attendance Tracking',
                  desc: 'Your semester summary updates automatically with authoritative event credit hours, attendance percentage, and searchable participation history.',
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
                  <h3 className="text-sm font-semibold text-ink">Transparent Calculation</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    See both your percentage and exact numerator/denominator of published eligible
                    events alongside cumulative EXC credit hours.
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
                  <h3 className="text-sm font-semibold text-ink">Strict Record Privacy</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">
                    Protected by server-side ID token verification and Firestore Security Rules so
                    no student can view or alter another student&rsquo;s attendance.
                  </p>
                </div>
              </div>
            </div>

            {/* Secure Administrative Management */}
            <div className="grid grid-cols-1 gap-10 border-t border-line pt-16 lg:grid-cols-12 lg:items-start">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
                  For NSS Administrators &amp; Faculty
                </p>
                <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink">
                  Built for 2,000+ students and scalable to 10,000+.
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-muted">
                  A dedicated administration portal with granular role separation, batched Excel
                  (.xlsx) attendance uploads, faculty roster management, semester controls, and
                  audit logging.
                </p>
                <div className="mt-6">
                  <Link to="/admin/login" className="btn-secondary text-xs">
                    Open Administrator Sign In →
                  </Link>
                </div>
              </div>
              <div className="card-padded space-y-4 lg:col-span-7">
                {[
                  {
                    label: 'Role-Based Access Control',
                    detail:
                      'Server-enforced permissions for Super Admin, NSS Admin, Faculty Coordinator, Attendance Manager, and Read-only Admin.',
                  },
                  {
                    label: 'High-Volume Bulk Attendance Processing',
                    detail:
                      'Upload 2,000+ register numbers via Excel (.xlsx) with dry-run preview, atomic batched writes below Firestore limits, progress tracking, and idempotent retries.',
                  },
                  {
                    label: 'Official Excel Reports & Audit Trail',
                    detail:
                      'Export event-wise, student-wise, and credit-hour Excel (.xlsx) workbooks from backend queries with every administrative action logged.',
                  },
                ].map((item, idx) => (
                  <div
                    key={item.label}
                    className={idx > 0 ? 'border-t border-line pt-4' : undefined}
                  >
                    <h3 className="text-sm font-semibold text-ink">{item.label}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Frequently Asked Questions */}
        <section id="faq" className="border-t border-line bg-surface py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Questions &amp; Answers
            </p>
            <h2 className="mt-2.5 text-3xl font-semibold tracking-tight text-ink">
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
      </main>

      {/* Institutional Footer */}
      <footer className="border-t border-line bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-center text-xs text-subtle sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <div>
            <p className="font-semibold text-ink">
              Service to the Society · National Service Scheme
            </p>
            <p className="mt-0.5">
              Vellore Institute of Technology (VIT), Vellore · &ldquo;Not Me, But You&rdquo;
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <Link to="/admin/login" className="hover:text-ink">
              Administrator Access
            </Link>
            <Link to="/terms" className="hover:text-ink">
              Terms of Service
            </Link>
            <Link to="/privacy" className="hover:text-ink">
              Privacy Policy
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}

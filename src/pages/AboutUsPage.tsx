import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { CONTACT_EMAIL, usePageSeo } from '@/lib/seo';

export function AboutUsPage() {
  usePageSeo({
    title: 'About Us | VIT NSS EXC Attendance Management System',
    description:
      'Learn about the VIT NSS EXC Attendance Management System — semester-wise student attendance tracking, EXC credit-hour calculation, and event participation history.',
    canonicalPath: '/about',
    ogType: 'article',
  });

  return (
    <PublicLayout subtitle="About Us">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-8 p-6 sm:p-10">
          <header className="border-b border-line pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              About This Portal
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              About Us
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              The VIT NSS EXC Attendance Management System (&ldquo;Service to the Society&rdquo;)
              is a dedicated web platform designed to organize National Service Scheme (NSS)
              Extra-Curricular (EXC) participation records clearly and accurately across academic
              semesters.
            </p>
          </header>

          <section className="space-y-3 text-sm leading-relaxed text-muted">
            <h2 className="text-lg font-semibold text-ink">Purpose of the Platform</h2>
            <p>
              Managing Extra-Curricular (EXC) NSS attendance across hundreds or thousands of
              student volunteers requires transparent record-keeping and reliable verification. This
              portal replaces scattered spreadsheets with a unified system where students can review
              their attendance records and authorized NSS coordinators can publish events, validate
              rosters, and record participation consistently.
            </p>
          </section>

          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">Core Capabilities</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-line bg-canvas/60 p-5">
                <h3 className="text-sm font-semibold text-ink">Student Attendance Tracking</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Displays each student&rsquo;s verified Present and Absent entries across published
                  NSS events so volunteers always know which activities have been recorded.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/60 p-5">
                <h3 className="text-sm font-semibold text-ink">EXC Credit-Hour Information</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Sums the official EXC credit hours assigned to each attended event directly,
                  showing earned hours alongside the total credit hours conducted in the selected
                  semester.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/60 p-5">
                <h3 className="text-sm font-semibold text-ink">Event Participation History</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Maintains a searchable, date-sorted history of NSS community service drives,
                  awareness programmes, blood donation camps, and outreach activities.
                </p>
              </div>
              <div className="rounded-xl border border-line bg-canvas/60 p-5">
                <h3 className="text-sm font-semibold text-ink">Semester-Wise Records</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">
                  Every faculty roster, event, and attendance record is strictly scoped to its
                  academic semester so current and archived terms remain isolated and easy to
                  review.
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-line bg-canvas p-5 text-sm leading-relaxed text-muted">
            <h2 className="text-sm font-semibold text-ink">Institutional Affiliation Notice</h2>
            <p className="mt-1.5">
              This portal is operated as an attendance and credit-hour tracking utility for NSS EXC
              participants and coordinators. It does not claim official institutional ownership or
              formal endorsement by Vellore Institute of Technology (VIT) unless independently
              verified through authorized university channels.{' '}
              <span className="font-medium text-warning">
                (Formal institutional endorsement statement: REQUIRES INSTITUTIONAL REVIEW.)
              </span>
            </p>
          </section>

          <section className="flex flex-col justify-between gap-4 border-t border-line pt-6 sm:flex-row sm:items-center">
            <p className="text-sm text-muted">
              Questions or feedback? Reach us at{' '}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-forest hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
              .
            </p>
            <div className="flex flex-wrap gap-2">
              <Link to="/contact" className="btn-secondary px-4 py-2 text-xs">
                Contact Us
              </Link>
              <Link to="/" className="btn-primary px-4 py-2 text-xs">
                Go to Home
              </Link>
            </div>
          </section>
        </article>
      </div>
    </PublicLayout>
  );
}

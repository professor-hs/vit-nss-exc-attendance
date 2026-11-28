import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { CONTACT_EMAIL, usePageSeo } from '@/lib/seo';

export function DisclaimerPage() {
  usePageSeo({
    title: 'Disclaimer | VIT NSS EXC Attendance Management System',
    description:
      'Read the disclaimer regarding attendance records, EXC credit-hour verification, institutional affiliation, and third-party advertisements on the VIT NSS EXC portal.',
    canonicalPath: '/disclaimer',
    ogType: 'article',
  });

  return (
    <PublicLayout subtitle="Disclaimer">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-6 p-6 sm:p-10">
          <header className="border-b border-line pb-6">
            <span className="inline-block rounded-md border border-warning-border bg-warning-bg px-2.5 py-1 text-xs font-semibold text-warning">
              NOTICE · INSTITUTIONAL AFFILIATION &amp; RECORDS REVIEW
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">Disclaimer</h1>
            <p className="mt-2 text-sm text-subtle">
              VIT NSS EXC Attendance Management System — Informational Accuracy &amp; Affiliation
              Notice
            </p>
          </header>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">1. Accuracy of Attendance Records</h2>
            <p>
              Attendance entries, event logs, and credit-hour totals displayed on this website are
              compiled from records submitted and maintained by authorized NSS coordinators and
              attendance managers. While care is taken to keep information accurate and up to date,
              records may be corrected or updated as event sheets are verified.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              2. EXC Credit-Hour Verification
            </h2>
            <p>
              Credit-hour totals shown in the portal are intended to help students and coordinators
              track NSS participation. Final EXC credit-hour recognition, academic eligibility, and
              transcript credit approval remain subject to applicable institutional verification,
              university regulations, and official coordinator sign-off.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              3. Verify Through Authorized Channels
            </h2>
            <p>
              Before relying on attendance counts or EXC credit-hour totals for academic
              submissions, semester clearances, or formal evaluations, users should confirm important
              details directly with their assigned NSS faculty coordinator or authorized
              institutional office.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              4. Third-Party Links &amp; Advertisements
            </h2>
            <p>
              Public pages on this website may contain links to external services or display
              third-party advertisements (such as Google AdSense, if enabled). Such links or
              advertisements do not imply endorsement, sponsorship, or recommendation by NSS,
              Vellore Institute of Technology, or the portal operators. Advertisements are never
              placed inside authenticated student dashboards or alongside private student attendance
              records.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              5. Institutional Affiliation Notice
            </h2>
            <p>
              This portal is maintained to assist with NSS EXC attendance record-keeping and does
              not misrepresent official institutional ownership or formal endorsement by Vellore
              Institute of Technology (VIT) unless independently confirmed by authorized university
              administration.{' '}
              <strong>DRAFT - REQUIRES INSTITUTIONAL REVIEW</strong>.
            </p>
          </section>

          <section className="space-y-2 border-t border-line pt-6 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">6. Contact</h2>
            <p>
              If you spot an inaccuracy or have questions regarding this disclaimer, email{' '}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-forest hover:underline"
              >
                {CONTACT_EMAIL}
              </a>{' '}
              or visit our{' '}
              <Link to="/contact" className="font-medium text-forest hover:underline">
                Contact Us
              </Link>{' '}
              page.
            </p>
          </section>
        </article>
      </div>
    </PublicLayout>
  );
}

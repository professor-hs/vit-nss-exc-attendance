import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import {
  CONTACT_EMAIL,
  CONTACT_PHONE_DISPLAY,
  CONTACT_PHONE_HREF,
  INSTAGRAM_HANDLE,
  INSTAGRAM_URL,
  usePageSeo,
} from '@/lib/seo';

export function ContactUsPage() {
  usePageSeo({
    title: 'Contact Us | VIT NSS EXC Attendance Management System',
    description:
      'Contact the VIT NSS EXC Attendance team via email (vitnss@vit.ac.in), Instagram (@nssvit_), or phone (+91 81228 82106) for attendance queries and support.',
    canonicalPath: '/contact',
    ogType: 'website',
  });

  return (
    <PublicLayout subtitle="Contact Us">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-8 p-6 sm:p-10">
          <header className="border-b border-line pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Get in Touch
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Contact Us
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              For questions about NSS EXC attendance records, missing event entries, portal access,
              or general inquiries, reach out using the official contact channels below.
            </p>
          </header>

          <section aria-label="Contact channels" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex flex-col justify-between rounded-xl border border-line bg-canvas/60 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-subtle">Email</p>
                <h2 className="mt-2 text-base font-semibold text-ink">Official NSS Email</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Best for attendance discrepancies, roster questions, and formal requests.
                </p>
              </div>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="mt-4 inline-flex items-center font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-line bg-canvas/60 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Instagram
                </p>
                <h2 className="mt-2 text-base font-semibold text-ink">NSS VIT Updates</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Follow announcements, event schedules, and campus outreach highlights.
                </p>
              </div>
              <a
                href={INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 inline-flex items-center font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
              >
                {INSTAGRAM_HANDLE}
              </a>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-line bg-canvas/60 p-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Phone
                </p>
                <h2 className="mt-2 text-base font-semibold text-ink">Contact Number</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Reach the NSS coordination desk during working hours for urgent queries.
                </p>
              </div>
              <a
                href={CONTACT_PHONE_HREF}
                className="mt-4 inline-flex items-center font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
              >
                {CONTACT_PHONE_DISPLAY}
              </a>
            </div>
          </section>

          <section className="rounded-xl border border-line bg-canvas p-6 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              Reporting an Attendance Discrepancy
            </h2>
            <p className="mt-2">
              To help coordinators verify your participation quickly, please include the following
              details when sending an email to{' '}
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="font-medium text-forest hover:underline"
              >
                {CONTACT_EMAIL}
              </a>
              :
            </p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5">
              <li>Your full name and VIT Registration Number (for example, 23MID0283).</li>
              <li>Your academic semester and assigned NSS faculty coordinator.</li>
              <li>The NSS event name, date, and venue you attended.</li>
              <li>Any supporting sign-in confirmation if requested by your coordinator.</li>
            </ul>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-xs text-subtle">
            <p>
              Please review our{' '}
              <Link to="/privacy" className="font-medium text-forest hover:underline">
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link to="/disclaimer" className="font-medium text-forest hover:underline">
                Disclaimer
              </Link>{' '}
              before sharing personal details.
            </p>
            <Link to="/" className="btn-secondary px-4 py-2 text-xs">
              ← Back to Home
            </Link>
          </section>
        </article>
      </div>
    </PublicLayout>
  );
}

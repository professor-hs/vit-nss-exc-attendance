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
    title: 'Contact Us | NSS EXC Attendance Management System',
    description:
      'Contact the NSS EXC Attendance Management System team via email, Instagram, or phone (+91 81228 82106) for assistance and attendance-related queries.',
    canonicalPath: '/contact',
    ogType: 'website',
  });

  return (
    <PublicLayout subtitle="Service to the Society">
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-8 p-6 sm:p-10">
          <header className="border-b border-line pb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Service to the Society
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">Contact Us</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-base">
              For assistance, attendance-related queries, technical issues, or suggestions, contact
              us through:
            </p>
          </header>

          <dl className="divide-y divide-line rounded-xl border border-line bg-canvas/50">
            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs font-semibold uppercase tracking-wider text-subtle">Email</dt>
              <dd>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </dd>
            </div>

            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Instagram
              </dt>
              <dd className="flex flex-col items-start gap-0.5 sm:items-end">
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
                >
                  {INSTAGRAM_HANDLE}
                </a>
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-muted underline-offset-2 hover:text-forest hover:underline"
                >
                  {INSTAGRAM_URL}
                </a>
              </dd>
            </div>

            <div className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-xs font-semibold uppercase tracking-wider text-subtle">
                Contact Number
              </dt>
              <dd>
                <a
                  href={CONTACT_PHONE_HREF}
                  className="font-mono text-sm font-semibold text-forest underline-offset-2 hover:underline"
                >
                  {CONTACT_PHONE_DISPLAY}
                </a>
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6 text-xs text-subtle">
            <p>
              View our{' '}
              <Link to="/privacy" className="font-medium text-forest hover:underline">
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link to="/disclaimer" className="font-medium text-forest hover:underline">
                Disclaimer
              </Link>
              .
            </p>
            <Link to="/" className="btn-secondary px-4 py-2 text-xs">
              ← Back to Home
            </Link>
          </div>
        </article>
      </div>
    </PublicLayout>
  );
}

import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { CONTACT_EMAIL, usePageSeo } from '@/lib/seo';

export function AboutUsPage() {
  usePageSeo({
    title: 'About Us | NSS EXC Attendance Management System',
    description:
      'The NSS EXC Attendance Management System simplifies tracking NSS event participation, EXC credit hours, and semester-wise attendance records.',
    canonicalPath: '/about',
    ogType: 'article',
  });

  return (
    <PublicLayout subtitle="Service to the Society">
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-6 p-6 sm:p-10">
          <header className="border-b border-line pb-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-forest">
              Service to the Society
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">About Us</h1>
          </header>

          <div className="space-y-4 text-sm leading-relaxed text-muted sm:text-base">
            <p>
              The NSS EXC Attendance Management System is a digital platform designed to simplify
              the tracking of NSS event participation and EXC attendance records.
            </p>
            <p>
              Students can access their attendance history, monitor eligible EXC credit hours, and
              review their semester-wise participation through a simple interface.
            </p>
            <p>Our aim is to make attendance information organized, accessible, and convenient.</p>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t border-line pt-6 sm:flex-row sm:items-center">
            <p className="text-sm text-muted">
              Questions or feedback? Contact{' '}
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
                Back to Login
              </Link>
            </div>
          </div>
        </article>
      </div>
    </PublicLayout>
  );
}

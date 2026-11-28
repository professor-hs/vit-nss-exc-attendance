import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { CONTACT_EMAIL, usePageSeo } from '@/lib/seo';

export function PrivacyPolicyPage() {
  usePageSeo({
    title: 'Privacy Policy | VIT NSS EXC Attendance Management System',
    description:
      'Privacy Policy explaining authentication, Firebase and Netlify hosting, student attendance data usage, cookies, advertising disclosure, and contact details.',
    canonicalPath: '/privacy',
    ogType: 'article',
  });

  return (
    <PublicLayout subtitle="Privacy Policy">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-6 p-6 sm:p-10">
          <header className="border-b border-line pb-6">
            <span className="inline-block rounded-md border border-warning-border bg-warning-bg px-2.5 py-1 text-xs font-semibold text-warning">
              DRAFT - REQUIRES INSTITUTIONAL REVIEW
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">Privacy Policy</h1>
            <p className="mt-2 text-sm text-subtle">
              VIT NSS EXC Attendance Management System — Data Protection, Cookies &amp; Privacy
              Notice
            </p>
          </header>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">1. Information We Collect</h2>
            <p>
              Public informational pages can be browsed without signing in. When students or
              administrators sign in to use the attendance portal, the system processes only the
              information required to operate NSS EXC attendance tracking:
            </p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                <strong>Authentication Information:</strong> Google account email address, display
                name, profile picture URL, and Firebase Authentication UID.
              </li>
              <li>
                <strong>EXC Roster Details:</strong> VIT registration number, student name,
                programme, school/department, academic semester, and assigned NSS faculty
                coordinator imported by authorized administrators.
              </li>
              <li>
                <strong>Attendance &amp; Credit-Hour Records:</strong> NSS event participation
                status (Present/Absent), event dates, semester associations, EXC credit hours
                earned, and semester totals.
              </li>
              <li>
                <strong>Administrative Audit Logs:</strong> Server-recorded logs of event changes,
                attendance uploads or removals, roster imports, access updates, and report exports.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">2. Google Authentication</h2>
            <p>
              Sign-in is powered by Google OAuth through Firebase Authentication. Student sign-in is
              restricted on the server to verified{' '}
              <code className="font-mono text-ink">@vitstudent.ac.in</code> and{' '}
              <code className="font-mono text-ink">@vit.ac.in</code> Google accounts. Administrator
              access is additionally verified against server-controlled role permissions. We never
              receive or store your Google password.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              3. Firebase &amp; Hosting Infrastructure
            </h2>
            <p>
              Authentication and database records are stored using Google Firebase (Firebase
              Authentication and Cloud Firestore). The website and backend API endpoints are hosted
              on Netlify. All requests between your browser and our servers are encrypted in transit
              over HTTPS.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">4. How Student Information Is Used</h2>
            <p>
              Student information is used strictly to authenticate portal access, display
              semester-wise NSS event attendance and EXC credit hours, and generate administrative
              Excel reports for authorized coordinators. Student records are never sold or shared
              with third-party marketers, and private attendance information is never displayed on
              public pages.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              5. Cookies, Browser Storage &amp; Advertising (Google AdSense)
            </h2>
            <p>
              This portal uses essential browser storage (<code className="font-mono text-ink">sessionStorage</code>{' '}
              and <code className="font-mono text-ink">localStorage</code>) to keep you signed in,
              remember your cookie preference, and accelerate page navigation.
            </p>
            <p>
              If Google AdSense or other third-party advertising is enabled on public informational
              pages in the future, third-party vendors (including Google) may use cookies to serve
              ads based on a visitor&rsquo;s prior visits to this or other websites. Users can opt
              out of personalized advertising through{' '}
              <a
                href="https://adssettings.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-forest underline underline-offset-2"
              >
                Google Ads Settings
              </a>{' '}
              or select &ldquo;Essential Only&rdquo; in our public-page consent banner.
              Advertisements are never shown inside authenticated student dashboards or alongside
              private attendance data.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">6. Data Security</h2>
            <p>
              Access to backend APIs is protected by server-side Firebase ID token verification,
              role-based authorization checks, rate limiting, and restrictive Cloud Firestore
              Security Rules that block all direct client-side database writes.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">7. Data Retention</h2>
            <p>
              Semester-wise attendance and EXC credit-hour records are retained across academic
              semesters so students and coordinators can review historical participation. Formal
              institutional retention timelines, deletion schedules, and designated data-protection
              governance details are pending institutional sign-off:{' '}
              <strong>DRAFT - REQUIRES INSTITUTIONAL REVIEW</strong>.
            </p>
          </section>

          <section className="space-y-2 border-t border-line pt-6 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">8. Contact Information</h2>
            <p>
              For privacy inquiries, data correction requests, or questions about this policy,
              contact{' '}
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

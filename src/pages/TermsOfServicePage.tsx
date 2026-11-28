import { Link } from 'react-router-dom';
import { PublicLayout } from '@/components/layout/PublicLayout';
import { CONTACT_EMAIL, usePageSeo } from '@/lib/seo';

export function TermsOfServicePage() {
  usePageSeo({
    title: 'Terms and Conditions | VIT NSS EXC Attendance Management System',
    description:
      'Terms and Conditions governing website usage, user responsibilities, NSS EXC attendance and credit-hour information, administrative roles, and third-party services.',
    canonicalPath: '/terms',
    ogType: 'article',
  });

  return (
    <PublicLayout subtitle="Terms and Conditions">
      <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6 sm:py-16">
        <article className="card-padded space-y-6 p-6 sm:p-10">
          <header className="border-b border-line pb-6">
            <span className="inline-block rounded-md border border-warning-border bg-warning-bg px-2.5 py-1 text-xs font-semibold text-warning">
              DRAFT - REQUIRES INSTITUTIONAL REVIEW
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">
              Terms and Conditions
            </h1>
            <p className="mt-2 text-sm text-subtle">
              Service to the Society — VIT NSS EXC Attendance Management System
            </p>
          </header>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">1. Website Usage &amp; Scope</h2>
            <p>
              By accessing or using the VIT NSS EXC Attendance Management System, you agree to use
              this platform solely for legitimate NSS Extra-Curricular (EXC) attendance tracking,
              event information, and coordination. Access to the authenticated student portal is
              restricted to verified{' '}
              <code className="font-mono text-ink">@vitstudent.ac.in</code> and{' '}
              <code className="font-mono text-ink">@vit.ac.in</code> Google accounts.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">2. User Responsibilities</h2>
            <p>
              Users are responsible for safeguarding their institutional Google credentials,
              entering accurate VIT registration numbers when querying records, and reporting any
              discrepancy in attendance promptly to authorized NSS coordinators.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              3. Attendance &amp; EXC Credit-Hour Information
            </h2>
            <p>
              Official NSS event participation entries and EXC credit hours are uploaded and
              maintained exclusively by authorized administrators. Earned EXC credit hours are
              summed directly from recorded event hours per semester. Official academic credit
              recognition remains subject to institutional verification and university policy.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">4. Administrative Permissions</h2>
            <p>
              Administrative access (Admin, Editor, NSS Admin, Faculty Coordinator, Attendance
              Manager, and Read-Only Viewer) is granted and enforced strictly on the server.
              Administrators must treat exported Excel workbooks and student rosters as confidential
              records. Sensitive administrative actions are recorded in the platform&rsquo;s
              server-side audit log.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">5. Acceptable Use</h2>
            <p>
              Users must not attempt to bypass authentication or role-based access controls, scrape
              or harvest student records, upload malformed or unauthorized attendance lists, submit
              malicious payloads, or disrupt service availability.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">6. Third-Party Services</h2>
            <p>
              This website relies on third-party infrastructure providers including Google Firebase
              (Authentication and Cloud Firestore) and Netlify (web hosting and serverless
              functions), and may display third-party advertisements (such as Google AdSense) on
              public pages only when configured. Use of those external services is subject to their
              respective terms and privacy policies.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">7. Website Availability</h2>
            <p>
              The portal is provided on an &ldquo;as-available&rdquo; basis. Scheduled maintenance,
              hosting limits, or third-party infrastructure outages may temporarily affect
              availability. Always retain official coordinator confirmations for critical academic
              deadlines.
            </p>
          </section>

          <section className="space-y-2 border-t border-line pt-6 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">
              8. Institutional Review &amp; Contact
            </h2>
            <p>
              Formal institutional legal terms, governing jurisdiction, and disciplinary procedures
              are pending final administrative review:{' '}
              <strong>DRAFT - REQUIRES INSTITUTIONAL REVIEW</strong>. For questions regarding these
              Terms and Conditions, contact{' '}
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

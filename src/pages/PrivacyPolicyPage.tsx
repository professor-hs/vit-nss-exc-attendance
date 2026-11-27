import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';

export function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <BrandLogo size="sm" subtitle="Privacy Policy" />
          </Link>
          <Link to="/" className="text-xs font-medium text-muted hover:text-ink">
            ← Back to Home
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6">
        <article className="card-padded space-y-6 p-8 sm:p-10">
          <div className="border-b border-line pb-6">
            <span className="inline-block rounded-md border border-warning-border bg-warning-bg px-2.5 py-1 text-xs font-semibold text-warning">
              DRAFT - REQUIRES INSTITUTIONAL REVIEW
            </span>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">Privacy Policy</h1>
            <p className="mt-2 text-sm text-subtle">
              Data Collection, Processing & Protection Notice — VIT NSS EXC Attendance Portal
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">1. Categories of Data Processed</h2>
            <p>The platform stores only the institutional data required to manage NSS EXC attendance:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>
                <strong>Identity & Authentication Data:</strong> Firebase Authentication UID,
                verified VIT Google email address (<code className="font-mono text-ink">@vitstudent.ac.in</code>{' '}
                or authorized administrator email), and display name.
              </li>
              <li>
                <strong>Academic Roster Data:</strong> VIT registration number, student name,
                institutional email, department, and academic year imported by authorized NSS
                administrators.
              </li>
              <li>
                <strong>Attendance & Credit-Hour Records:</strong> Event participation entries,
                event dates, semester associations, EXC credit hours earned, and aggregated semester
                summaries.
              </li>
              <li>
                <strong>Administrative Audit Logs:</strong> Server-recorded logs of event updates,
                bulk attendance uploads, roster imports, identity verifications, and report exports.
              </li>
            </ul>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">2. How Data Is Used & Protected</h2>
            <p>
              Student data is used solely to verify student identity, compute semester EXC credit
              hours and attendance percentages, and generate official institutional attendance
              reports. Access is enforced through Firebase ID token verification, server-side role
              checks, and Cloud Firestore Security Rules. Students can access only their own
              profile and attendance records. No student data is sold or shared for advertising.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">3. Infrastructure & Hosting</h2>
            <p>
              Authentication and database services are hosted on Google Firebase (Firebase
              Authentication and Cloud Firestore), and web/serverless endpoints are hosted on
              Netlify. All traffic is transmitted over HTTPS.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">4. Data Retention & Institutional Contact</h2>
            <p>
              Historical semester attendance records are preserved across semesters to support
              multi-semester EXC credit tracking. Formal institutional retention periods, archival
              schedules, and designated data-protection officer contact information must be
              confirmed prior to production sign-off:{' '}
              <strong>DRAFT - REQUIRES INSTITUTIONAL REVIEW</strong>.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}

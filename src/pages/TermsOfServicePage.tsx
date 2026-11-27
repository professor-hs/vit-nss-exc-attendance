import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';

export function TermsOfServicePage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <BrandLogo size="sm" subtitle="Terms of Service" />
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
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-ink">
              Terms of Service
            </h1>
            <p className="mt-2 text-sm text-subtle">
              Service to the Society — VIT NSS EXC Attendance Management System (Fall Semester
              2026–27)
            </p>
          </div>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">1. Institutional Scope & Eligibility</h2>
            <p>
              This platform is operated to record and display Extra-Curricular (EXC) National
              Service Scheme (NSS) event attendance and credit hours for registered students and
              authorized administrators of Vellore Institute of Technology (VIT), Vellore. Student
              access is restricted to verified institutional Google accounts ending in{' '}
              <code className="font-mono text-ink">@vitstudent.ac.in</code> whose registration
              number matches the administrator-imported NSS student roster.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">2. Account Verification & Integrity</h2>
            <p>
              Upon initial sign-in, each student links their verified institutional Google account
              to their VIT registration number. Once verified, a registration number cannot be
              reassigned by a student independently. Attempting to access another student&rsquo;s
              attendance records, falsify registration numbers, or bypass administrative access
              controls is strictly prohibited.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">3. Attendance Records & Discrepancies</h2>
            <p>
              Official attendance entries and EXC credit hours are uploaded exclusively by
              authorized NSS administrators from authoritative event records. Students should review
              their dashboard regularly and report any discrepancy to their NSS faculty coordinator
              or board administrator.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">4. Administrative Responsibilities</h2>
            <p>
              Authorized administrators (Super Admin, NSS Admin, Faculty Coordinator, Attendance
              Manager, Read-only Admin) must protect exported CSV sheets and roster files as
              confidential institutional student records. All administrative mutations and report
              exports are logged in the platform&rsquo;s server-side audit log.
            </p>
          </section>

          <section className="space-y-2 text-sm leading-relaxed text-muted">
            <h2 className="text-base font-semibold text-ink">5. Institutional Governance & Contact</h2>
            <p>
              Official institutional approval, disciplinary rules, and formal grievance contact
              details are pending final institutional review:{' '}
              <strong>DRAFT - REQUIRES INSTITUTIONAL REVIEW</strong>.
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}

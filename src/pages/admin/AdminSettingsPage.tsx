import React, { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_ATTENDANCE_POLICY,
  type AttendancePolicyConfig,
  type AttendancePolicyMode,
  type EventStatus,
  type SemesterRecord,
} from '@shared/types';
import { EVENT_STATUSES } from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { IconRefresh } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

export function AdminSettingsPage() {
  const { refreshSession } = useAuth();

  const [policy, setPolicy] = useState<AttendancePolicyConfig>(DEFAULT_ATTENDANCE_POLICY);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [securityInfo, setSecurityInfo] = useState<{
    adminEmail: string;
    allowlistCount: number;
    authMode: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminSettings({ pageSize: 10 });
      setPolicy(res.policy);
      setSemesters(res.semesters);
      setSecurityInfo(res.securityInfo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const toggleStatus = (status: EventStatus) => {
    setPolicy((prev) => {
      const exists = prev.eligibleStatuses.includes(status);
      const next = exists
        ? prev.eligibleStatuses.filter((s) => s !== status)
        : [...prev.eligibleStatuses, status];
      return { ...prev, eligibleStatuses: next };
    });
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (policy.eligibleStatuses.length === 0) {
      setError('Select at least one eligible event status.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await api.updateAttendancePolicy(policy);
      setPolicy(res.policy);
      setSuccess(res.message);
      await refreshSession();
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance policy.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecalculate = async () => {
    setRecalculating(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.recalculateSemesterSummaries(policy.activeSemesterId);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recalculate summaries.');
    } finally {
      setRecalculating(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Settings</h1>
          <p className="mt-1 text-sm text-subtle">
            Configure EXC attendance percentage formulas, active semester defaults, and server
            summary reconciliation.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {success && (
          <AlertBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
        )}

        {loading && semesters.length === 0 ? (
          <LoadingScreen fullPage={false} message="Loading system settings…" />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form onSubmit={handleSavePolicy} className="card-padded space-y-4 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-ink">Attendance Policy</h2>
                <button
                  type="button"
                  disabled={recalculating}
                  onClick={() => void handleRecalculate()}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  <IconRefresh className="h-3.5 w-3.5" />
                  {recalculating ? 'Recalculating…' : 'Reconcile Summaries'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="activeSemesterSelect" className="label-text">
                    Active Semester
                  </label>
                  <select
                    id="activeSemesterSelect"
                    className="input-field"
                    value={policy.activeSemesterId}
                    onChange={(e) => {
                      const chosen = semesters.find((s) => s.semesterId === e.target.value);
                      setPolicy((p) => ({
                        ...p,
                        activeSemesterId: e.target.value,
                        activeSemester: chosen?.semesterName ?? p.activeSemester,
                      }));
                    }}
                  >
                    {semesters.map((s) => (
                      <option key={s.semesterId} value={s.semesterId}>
                        {s.semesterName} ({s.semesterId})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="calcMode" className="label-text">
                    Calculation Formula
                  </label>
                  <select
                    id="calcMode"
                    className="input-field"
                    value={policy.calculationMode}
                    onChange={(e) =>
                      setPolicy((p) => ({
                        ...p,
                        calculationMode: e.target.value as AttendancePolicyMode,
                      }))
                    }
                  >
                    <option value="event_count">
                      Event Count (Attended / Eligible Events)
                    </option>
                    <option value="credit_hours">
                      Credit Hours (Earned / Target Hours)
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="minPct" className="label-text">
                    Target Attendance Percentage (%)
                  </label>
                  <input
                    id="minPct"
                    type="number"
                    min="0"
                    max="100"
                    className="input-field"
                    value={policy.minimumAttendancePercent}
                    onChange={(e) =>
                      setPolicy((p) => ({
                        ...p,
                        minimumAttendancePercent: Number(e.target.value),
                      }))
                    }
                  />
                </div>

                <div>
                  <label htmlFor="targetHours" className="label-text">
                    Target EXC Credit Hours
                  </label>
                  <input
                    id="targetHours"
                    type="number"
                    min="1"
                    max="500"
                    className="input-field"
                    value={policy.targetCreditHours}
                    onChange={(e) =>
                      setPolicy((p) => ({
                        ...p,
                        targetCreditHours: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div>
                <p className="label-text">Eligible Event Statuses</p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {EVENT_STATUSES.map((status) => (
                    <label
                      key={status}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={policy.eligibleStatuses.includes(status)}
                        onChange={() => toggleStatus(status)}
                        className="h-4 w-4 rounded border-line text-forest focus:ring-forest"
                      />
                      {status}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end border-t border-line pt-4">
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? 'Saving & Recalculating…' : 'Save Policy Settings'}
                </button>
              </div>
            </form>

            <div className="card-padded space-y-4 lg:col-span-5">
              <h2 className="text-base font-semibold text-ink">
                Server-Enforced Role Separation
              </h2>
              <p className="text-xs leading-relaxed text-muted">
                Administrator permissions are assigned strictly on the server via Firebase Custom
                Claims or the <code className="font-mono text-ink">ADMIN_ALLOWLIST</code> and{' '}
                <code className="font-mono text-ink">ADMIN_ROLES</code> Netlify environment
                variables.
              </p>

              {securityInfo && (
                <dl className="space-y-2.5 rounded-lg border border-line bg-canvas p-4 text-xs">
                  <div>
                    <dt className="text-subtle">Authenticated Admin</dt>
                    <dd className="mt-0.5 font-mono font-semibold text-ink">
                      {securityInfo.adminEmail}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-subtle">Configured Allowlist Entries</dt>
                    <dd className="mt-0.5 font-medium text-ink">{securityInfo.allowlistCount}</dd>
                  </div>
                  <div>
                    <dt className="text-subtle">Verification Layer</dt>
                    <dd className="mt-0.5 font-medium text-forest">{securityInfo.authMode}</dd>
                  </div>
                </dl>
              )}

              <div className="border-t border-line pt-4 text-xs text-subtle">
                <p className="font-medium text-ink">Role Hierarchy</p>
                <ul className="mt-1.5 space-y-1">
                  <li>
                    <strong className="text-ink">Super Admin:</strong> Full platform &amp; settings
                  </li>
                  <li>
                    <strong className="text-ink">NSS Admin:</strong> Events, attendance, roster,
                    semesters
                  </li>
                  <li>
                    <strong className="text-ink">Faculty Coordinator:</strong> Events, attendance,
                    reports
                  </li>
                  <li>
                    <strong className="text-ink">Attendance Manager:</strong> Attendance upload
                    &amp; student records
                  </li>
                  <li>
                    <strong className="text-ink">Read-only Admin:</strong> View &amp; export only
                  </li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

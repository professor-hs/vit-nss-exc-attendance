import React, { useCallback, useEffect, useState } from 'react';
import type { SemesterRecord, SemesterStatus } from '@shared/types';
import { normalizeSemesterId, SEMESTER_STATUSES } from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { IconCheck } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

export function SemestersPage() {
  const { policy, refreshSession } = useAuth();

  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [activeSemesterId, setActiveSemesterId] = useState(policy.activeSemesterId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [semesterId, setSemesterId] = useState('');
  const [semesterName, setSemesterName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026–27');
  const [startDate, setStartDate] = useState('2027-01-01');
  const [endDate, setEndDate] = useState('2027-05-31');
  const [status, setStatus] = useState<SemesterStatus>('Upcoming');
  const [facultyCount, setFacultyCount] = useState('8');
  const [setAsActive, setSetAsActive] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const loadSemesters = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listSemesters();
      setSemesters(res.semesters);
      setActiveSemesterId(res.activeSemesterId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load semesters.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSemesters();
  }, [loadSemesters]);

  const resetForm = () => {
    setEditingId(null);
    setSemesterId('');
    setSemesterName('');
    setAcademicYear('2026–27');
    setStartDate('2027-01-01');
    setEndDate('2027-05-31');
    setStatus('Upcoming');
    setFacultyCount('8');
    setSetAsActive(false);
  };

  const startEdit = (sem: SemesterRecord) => {
    setEditingId(sem.semesterId);
    setSemesterId(sem.semesterId);
    setSemesterName(sem.semesterName);
    setAcademicYear(sem.academicYear);
    setStartDate(sem.startDate);
    setEndDate(sem.endDate);
    setStatus(sem.status);
    setFacultyCount(String(sem.facultyCount ?? 8));
    setSetAsActive(sem.semesterId === activeSemesterId);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFacultyCount = Number(facultyCount);
    if (!Number.isInteger(parsedFacultyCount) || parsedFacultyCount < 1 || parsedFacultyCount > 50) {
      setError('Number of faculties must be a whole number between 1 and 50.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await api.saveSemester({
        semesterId: semesterId || normalizeSemesterId(semesterName),
        semesterName,
        academicYear,
        startDate,
        endDate,
        status: setAsActive ? 'Active' : status,
        facultyCount: parsedFacultyCount,
        setAsActive,
      });
      setSemesters(res.semesters);
      setSuccess(res.message);
      resetForm();
      await refreshSession();
      await loadSemesters();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save semester.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusQuickChange = async (
    sem: SemesterRecord,
    nextStatus: SemesterStatus,
    activate = false
  ) => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.saveSemester({
        semesterId: sem.semesterId,
        semesterName: sem.semesterName,
        academicYear: sem.academicYear,
        startDate: sem.startDate,
        endDate: sem.endDate,
        status: nextStatus,
        facultyCount: sem.facultyCount,
        setAsActive: activate,
      });
      setSemesters(res.semesters);
      setSuccess(
        activate
          ? `Active semester switched to ${sem.semesterName}. Historical records preserved.`
          : `Semester "${sem.semesterName}" marked ${nextStatus}.`
      );
      await refreshSession();
      await loadSemesters();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update semester.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Semester Management
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Create, activate, and close academic semesters. Historical semester attendance is never
            deleted or mixed across terms.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {success && (
          <AlertBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="card overflow-hidden lg:col-span-7">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="text-sm font-semibold text-ink">
                Academic Semesters ({semesters.length})
              </h2>
              <span className="text-xs text-subtle">Historical data preserved</span>
            </div>

            {loading ? (
              <LoadingScreen fullPage={false} message="Loading semesters…" />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-xs">
                  <thead className="bg-canvas text-left font-medium text-subtle">
                    <tr>
                      <th className="px-4 py-3">Semester</th>
                      <th className="px-4 py-3">ID</th>
                      <th className="px-4 py-3">Dates</th>
                      <th className="px-4 py-3 text-right">Faculties</th>
                      <th className="px-4 py-3 text-right">Events</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {semesters.map((sem) => {
                      const isActive = sem.semesterId === activeSemesterId;
                      return (
                        <tr key={sem.semesterId} className="hover:bg-canvas/60">
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-ink">{sem.semesterName}</p>
                            <p className="text-[11px] text-subtle">{sem.academicYear}</p>
                          </td>
                          <td className="px-4 py-3.5 font-mono text-muted">{sem.semesterId}</td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-muted">
                            {sem.startDate} → {sem.endDate}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold text-forest-dark">
                            {sem.facultyCount ?? 8}
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold text-ink">
                            {sem.eligibleEventCount ?? 0}
                          </td>
                          <td className="px-4 py-3.5">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                                <IconCheck className="h-3 w-3 text-forest" />
                                Active
                              </span>
                            ) : (
                              <span className="rounded-md border border-line bg-canvas px-2 py-0.5 font-medium text-muted">
                                {sem.status}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {!isActive && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    void handleStatusQuickChange(sem, 'Active', true)
                                  }
                                  className="rounded-md border border-sage-border bg-sage px-2 py-1 text-[11px] font-medium text-forest-dark"
                                >
                                  Activate
                                </button>
                              )}
                              {sem.status !== 'Completed' && !isActive && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    void handleStatusQuickChange(sem, 'Completed', false)
                                  }
                                  className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-muted hover:bg-canvas"
                                >
                                  Close
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEdit(sem)}
                                className="rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas"
                              >
                                Edit
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="card-padded space-y-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-ink">
                {editingId ? `Edit Semester (${editingId})` : 'Create Semester'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-forest hover:underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div>
              <label htmlFor="semesterNameInput" className="label-text">
                Semester Name <span className="text-danger">*</span>
              </label>
              <input
                id="semesterNameInput"
                type="text"
                placeholder="Winter Semester 2026–27"
                value={semesterName}
                onChange={(e) => {
                  setSemesterName(e.target.value);
                  if (!editingId) setSemesterId(normalizeSemesterId(e.target.value));
                }}
                className="input-field"
                required
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="semesterIdInput" className="label-text">
                  Semester ID <span className="text-danger">*</span>
                </label>
                <input
                  id="semesterIdInput"
                  type="text"
                  placeholder="winter_2026_27"
                  value={semesterId}
                  disabled={Boolean(editingId)}
                  onChange={(e) => setSemesterId(e.target.value.toLowerCase())}
                  className="input-field font-mono"
                  required
                />
              </div>
              <div>
                <label htmlFor="academicYearInput" className="label-text">
                  Academic Year <span className="text-danger">*</span>
                </label>
                <input
                  id="academicYearInput"
                  type="text"
                  placeholder="2026–27"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="semStartDate" className="label-text">
                  Start Date <span className="text-danger">*</span>
                </label>
                <input
                  id="semStartDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label htmlFor="semEndDate" className="label-text">
                  End Date <span className="text-danger">*</span>
                </label>
                <input
                  id="semEndDate"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="semFacultyCountInput" className="label-text">
                  Number of Faculties <span className="text-danger">*</span>
                </label>
                <input
                  id="semFacultyCountInput"
                  type="number"
                  min={1}
                  max={50}
                  step={1}
                  value={facultyCount}
                  onChange={(e) => setFacultyCount(e.target.value)}
                  className="input-field"
                  required
                />
                <p className="mt-1 text-[11px] text-subtle">
                  Creates this many faculty slots for the semester.
                </p>
              </div>
              <div>
                <label htmlFor="semStatusSelect" className="label-text">
                  Status
                </label>
                <select
                  id="semStatusSelect"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as SemesterStatus)}
                  className="input-field"
                >
                  {SEMESTER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 rounded-lg border border-line bg-canvas p-3 text-xs text-muted">
              <input
                type="checkbox"
                checked={setAsActive}
                onChange={(e) => setSetAsActive(e.target.checked)}
                className="h-4 w-4 rounded border-line text-forest focus:ring-forest"
              />
              <span>Set as active default semester across portals</span>
            </label>

            <button type="submit" disabled={saving} className="btn-primary w-full">
              {saving ? 'Saving…' : editingId ? 'Update Semester' : 'Create Semester'}
            </button>
          </form>
        </div>
      </div>
    </AdminLayout>
  );
}

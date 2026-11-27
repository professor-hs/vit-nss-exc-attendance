import { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceRecord,
  SemesterRecord,
  StudentAttendanceSummary,
} from '@shared/types';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  IconChevronLeft,
  IconChevronRight,
  IconRefresh,
  IconSearch,
} from '@/components/common/Icons';
import { StatCard } from '@/components/common/StatCard';
import { AttendanceStatusBadge } from '@/components/common/StatusBadge';
import { StudentLayout } from '@/components/layout/StudentLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatEventDate } from '@/lib/format';

export function StudentDashboardPage() {
  const { profile, policy, semesters: initialSemesters } = useAuth();

  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [semesterList, setSemesterList] = useState<SemesterRecord[]>(initialSemesters);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Present'>('ALL');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [showProfilePanel, setShowProfilePanel] = useState(false);

  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [summary, setSummary] = useState<StudentAttendanceSummary | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingTable, setLoadingTable] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPageIndex = cursorStack.length;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setCursorStack([undefined]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setError(null);
    try {
      const res = await api.getStudentSummary({ semesterId });
      setSummary(res.summary);
      if (res.semesters?.length) {
        setSemesterList(res.semesters);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance summary.');
    } finally {
      setLoadingSummary(false);
    }
  }, [semesterId]);

  const loadAttendance = useCallback(async () => {
    setLoadingTable(true);
    setError(null);
    try {
      const res = await api.getStudentAttendance({
        semesterId,
        search: debouncedSearch || undefined,
        sort: sortDir,
        pageSize,
        cursor: currentCursor,
      });
      setRecords(res.records);
      setTotalRecords(res.totalRecords);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance records.');
    } finally {
      setLoadingTable(false);
    }
  }, [semesterId, debouncedSearch, sortDir, pageSize, currentCursor]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const selectedSemesterObj = semesterList.find((s) => s.semesterId === semesterId);
  const displaySemesterName =
    selectedSemesterObj?.semesterName ?? summary?.semester ?? policy.activeSemester;
  const displayFacultyName = summary?.facultyName || profile?.facultyName || '';

  const visibleRecords =
    statusFilter === 'ALL'
      ? records
      : records.filter((r) => r.attendanceStatus === statusFilter);

  const pct = Math.min(100, Math.max(0, summary?.attendancePercentage ?? 0));
  const minTarget = summary?.minimumAttendancePercent ?? 75;

  return (
    <StudentLayout>
      <div className="space-y-6">
        {/* Dashboard Header */}
        <section className="card-padded">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-forest">
                Student EXC Dashboard
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Welcome, {summary?.studentName || profile?.displayName || 'Student'}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
                <span>
                  Registration Number:{' '}
                  <span className="font-mono font-medium text-ink">
                    {profile?.registrationNumber}
                  </span>
                </span>
                <span>·</span>
                <span>
                  Semester: <span className="font-medium text-ink">{displaySemesterName}</span>
                </span>
                {displayFacultyName && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-sage-border bg-sage px-2.5 py-0.5 text-xs font-medium text-forest-dark">
                      NSS Faculty: {displayFacultyName}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Select semester"
                value={semesterId}
                onChange={(e) => {
                  setSemesterId(e.target.value);
                  setCursorStack([undefined]);
                }}
                className="input-field w-auto min-w-[200px] py-2 text-xs font-medium"
              >
                {semesterList.map((sem) => (
                  <option key={sem.semesterId} value={sem.semesterId}>
                    {sem.semesterName} {sem.status === 'Active' ? '(Active)' : ''}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowProfilePanel((v) => !v)}
                className="btn-secondary px-3 py-2 text-xs"
              >
                {showProfilePanel ? 'Hide Profile' : 'Profile'}
              </button>

              <button
                type="button"
                onClick={() => {
                  void loadSummary();
                  void loadAttendance();
                }}
                className="btn-secondary px-3 py-2 text-xs"
                title="Refresh attendance records"
              >
                <IconRefresh className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            </div>
          </div>

          {/* Read-Only Verified Student Profile Panel */}
          {showProfilePanel && profile && (
            <div className="mt-6 border-t border-line pt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Verified Student Identity (Read-Only)
                </h2>
                <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-medium text-forest-dark">
                  Verified Account
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-subtle">Full Name</dt>
                  <dd className="mt-0.5 font-medium text-ink">{profile.displayName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">VIT Registration Number</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink">
                    {profile.registrationNumber || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">Institutional Email</dt>
                  <dd className="mt-0.5 font-medium text-ink">{profile.email}</dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">Assigned NSS Faculty</dt>
                  <dd className="mt-0.5 font-medium text-forest-dark">
                    {displayFacultyName || 'Not assigned yet'}
                  </dd>
                </div>
                {profile.programme && (
                  <div>
                    <dt className="text-xs text-subtle">Programme</dt>
                    <dd className="mt-0.5 font-medium text-ink">{profile.programme}</dd>
                  </div>
                )}
                {profile.department && (
                  <div>
                    <dt className="text-xs text-subtle">School</dt>
                    <dd className="mt-0.5 font-medium text-ink">{profile.department}</dd>
                  </div>
                )}
                {profile.academicYear && (
                  <div>
                    <dt className="text-xs text-subtle">Academic Year</dt>
                    <dd className="mt-0.5 font-medium text-ink">{profile.academicYear}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-subtle">Account Status</dt>
                  <dd className="mt-0.5 font-medium text-forest">Verified &amp; Identity Locked</dd>
                </div>
              </dl>
            </div>
          )}
        </section>

        {error && (
          <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
        )}

        {/* 4 Summary Metrics */}
        <section aria-label="Attendance summary metrics">
          {loadingSummary && !summary ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="card h-28 animate-pulse bg-surface p-5">
                  <div className="h-3 w-28 rounded bg-line" />
                  <div className="mt-4 h-7 w-16 rounded bg-line" />
                  <div className="mt-3 h-2.5 w-32 rounded bg-canvas" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Total Eligible Events"
                value={summary?.totalEventsConducted ?? 0}
                helperText={`Published eligible events (${displaySemesterName})`}
              />
              <StatCard
                label="Events Attended"
                value={summary?.eventsAttended ?? 0}
                helperText="Verified NSS events marked Present"
                accent="forest"
              />
              <StatCard
                label="EXC Credit Hours Earned"
                value={formatCreditHours(summary?.totalCreditHoursEarned ?? 0)}
                helperText="Calculated from official event credit hours"
              />
              <StatCard
                label="Attendance Percentage"
                value={`${summary?.attendancePercentage ?? 0}%`}
                helperText={
                  summary && summary.denominator > 0
                    ? `${summary.numerator} / ${summary.denominator} ${
                        summary.calculationMode === 'credit_hours' ? 'credit hrs' : 'eligible events'
                      }`
                    : 'No eligible events published yet'
                }
                accent={pct >= minTarget ? 'forest' : 'default'}
              />
            </div>
          )}
        </section>

        {/* Attendance Overview Progress Visualization */}
        {summary && (
          <section className="card-padded" aria-label="Attendance overview">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-ink">Attendance Overview</h2>
                <p className="mt-0.5 text-xs text-subtle">{summary.policyExplanation}</p>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-lg font-semibold text-ink">
                  {summary.attendancePercentage}%
                </span>
                <span className="ml-2 text-xs text-subtle">Target: {minTarget}%</span>
              </div>
            </div>

            <div className="relative mt-4 h-2.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-forest transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </section>
        )}

        {/* Attendance History */}
        <section className="card overflow-hidden">
          <div className="flex flex-col justify-between gap-3 border-b border-line px-6 py-4 lg:flex-row lg:items-center">
            <div>
              <h2 className="text-base font-semibold text-ink">Attendance History</h2>
              <p className="mt-0.5 text-xs text-subtle">
                {displaySemesterName}
                {displayFacultyName ? ` · Faculty: ${displayFacultyName}` : ''} · {totalRecords}{' '}
                {totalRecords === 1 ? 'recorded event' : 'recorded events'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:w-52 sm:flex-initial">
                <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search event name…"
                  className="input-field py-1.5 pl-9 text-xs"
                />
              </div>

              <select
                aria-label="Filter by attendance status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Present')}
                className="input-field w-auto py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="Present">Present</option>
              </select>

              <select
                aria-label="Records per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value) as 25 | 50);
                  setCursorStack([undefined]);
                }}
                className="input-field w-auto py-1.5 text-xs"
              >
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>

              <button
                type="button"
                onClick={() => {
                  setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                  setCursorStack([undefined]);
                }}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Date: {sortDir === 'desc' ? 'Newest' : 'Oldest'}
              </button>
            </div>
          </div>

          {loadingTable ? (
            <div className="space-y-3 p-6">
              {[1, 2, 3, 4].map((row) => (
                <div key={row} className="h-10 animate-pulse rounded-lg bg-canvas" />
              ))}
            </div>
          ) : visibleRecords.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={debouncedSearch ? 'No matching events found' : 'No attendance records yet'}
                description={
                  debouncedSearch
                    ? `No attended NSS events matched "${debouncedSearch}".`
                    : `Verified attendance records for ${displaySemesterName} will appear here once uploaded by NSS administrators.`
                }
                action={
                  debouncedSearch ? (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="btn-secondary text-xs"
                    >
                      Clear Search
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="divide-y divide-line sm:hidden">
                {visibleRecords.map((record, index) => {
                  const serialNo = (currentPageIndex - 1) * pageSize + index + 1;
                  return (
                    <div key={record.attendanceId} className="space-y-2 px-4 py-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-ink">
                            <span className="mr-1.5 font-mono text-xs text-subtle">
                              #{serialNo}
                            </span>
                            {record.eventNameSnapshot}
                          </p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {record.categorySnapshot || 'NSS Activity'} ·{' '}
                            {record.semesterSnapshot || displaySemesterName}
                          </p>
                        </div>
                        <AttendanceStatusBadge status={record.attendanceStatus} />
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted">
                        <span>{formatEventDate(record.eventDateSnapshot)}</span>
                        <span className="font-semibold text-ink">
                          {formatCreditHours(record.creditHoursSnapshot)} EXC hrs
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop & Tablet Table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="min-w-full divide-y divide-line text-sm">
                  <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                    <tr>
                      <th className="w-14 px-6 py-3">S.No</th>
                      <th className="px-6 py-3">Event Name</th>
                      <th className="px-6 py-3">Event Date</th>
                      <th className="px-6 py-3">Category</th>
                      <th className="px-6 py-3">Semester</th>
                      <th className="px-6 py-3 text-right">Credit Hours</th>
                      <th className="px-6 py-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {visibleRecords.map((record, index) => {
                      const serialNo = (currentPageIndex - 1) * pageSize + index + 1;
                      return (
                        <tr
                          key={record.attendanceId}
                          className="transition-colors hover:bg-canvas/60"
                        >
                          <td className="whitespace-nowrap px-6 py-3.5 font-mono text-xs text-subtle">
                            {serialNo}
                          </td>
                          <td className="px-6 py-3.5 font-medium text-ink">
                            {record.eventNameSnapshot}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-muted">
                            {formatEventDate(record.eventDateSnapshot)}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-muted">
                            {record.categorySnapshot || 'NSS Activity'}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-xs text-subtle">
                            {record.semesterSnapshot || displaySemesterName}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-right font-semibold text-ink">
                            {formatCreditHours(record.creditHoursSnapshot)}
                          </td>
                          <td className="whitespace-nowrap px-6 py-3.5 text-right">
                            <AttendanceStatusBadge status={record.attendanceStatus} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-line bg-canvas/80 text-xs font-semibold text-ink">
                    <tr>
                      <td colSpan={5} className="px-6 py-3.5 text-right">
                        Total Earned EXC Credit Hours ({displaySemesterName})
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right text-forest">
                        {formatCreditHours(summary?.totalCreditHoursEarned ?? 0)} hrs
                      </td>
                      <td className="px-6 py-3.5" />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {(currentPageIndex > 1 || hasMore) && (
                <div className="flex items-center justify-between border-t border-line bg-surface px-6 py-3 text-xs text-muted">
                  <span>
                    Page <strong className="text-ink">{currentPageIndex}</strong> · Showing{' '}
                    {visibleRecords.length} of{' '}
                    <strong className="text-ink">{totalRecords}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                      }
                      disabled={currentPageIndex <= 1}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <IconChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
                      }}
                      disabled={!hasMore || !nextCursor}
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      Next
                      <IconChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <p className="py-2 text-center text-xs font-medium text-subtle">
          &ldquo;Your contribution towards society makes a difference.&rdquo;
        </p>
      </div>
    </StudentLayout>
  );
}

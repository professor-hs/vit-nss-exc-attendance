import React, { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceRecord,
  SemesterRecord,
  StudentAttendanceSummary,
} from '@shared/types';
import {
  isValidVitRegistrationNumber,
  normalizeRegistrationNumber,
} from '@shared/validation';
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
import { usePageSeo } from '@/lib/seo';

export function StudentDashboardPage() {
  usePageSeo({
    title: 'Student Dashboard | VIT NSS EXC Attendance',
    description: 'Authenticated student attendance and EXC credit-hour portal.',
    canonicalPath: '/dashboard',
    noIndex: true,
  });

  const { profile, policy, semesters: initialSemesters } = useAuth();

  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [semesterList, setSemesterList] = useState<SemesterRecord[]>(initialSemesters);
  const [activeRegNo, setActiveRegNo] = useState(profile?.registrationNumber || '');
  const [lookupInput, setLookupInput] = useState(profile?.registrationNumber || '');
  const [viewedStudentProfile, setViewedStudentProfile] = useState<{
    registrationNumber: string;
    studentName?: string;
    programme?: string;
    department?: string;
    academicYear?: string;
    facultyName?: string;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Present' | 'Absent'>('ALL');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [showProfilePanel, setShowProfilePanel] = useState(false);

  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [summary, setSummary] = useState<StudentAttendanceSummary | null>(null);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [presentCount, setPresentCount] = useState(0);
  const [absentCount, setAbsentCount] = useState(0);
  const [totalPossibleHours, setTotalPossibleHours] = useState(0);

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

  useEffect(() => {
    if (!activeRegNo && profile?.registrationNumber) {
      setActiveRegNo(profile.registrationNumber);
      setLookupInput(profile.registrationNumber);
    }
  }, [activeRegNo, profile?.registrationNumber]);

  const handleLookupRegNo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeRegistrationNumber(lookupInput);
    if (!cleaned) {
      setError('Please enter a VIT Registration Number.');
      return;
    }
    if (!isValidVitRegistrationNumber(cleaned)) {
      setError(
        'Invalid VIT Registration Number format. Expected format like 23MID0283 or 25BBA0017.'
      );
      return;
    }
    setError(null);
    setLookupInput(cleaned);
    setActiveRegNo(cleaned);
    setCursorStack([undefined]);
  };

  const loadSummary = useCallback(async () => {
    if (!activeRegNo) return;
    setLoadingSummary(true);
    setError(null);
    try {
      const res = await api.getStudentSummary({
        semesterId,
        registrationNumber: activeRegNo,
      });
      setSummary(res.summary);
      setViewedStudentProfile(res.studentProfile ?? null);
      if (res.semesters?.length) {
        setSemesterList(res.semesters);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load attendance summary.');
    } finally {
      setLoadingSummary(false);
    }
  }, [semesterId, activeRegNo]);

  const loadAttendance = useCallback(async () => {
    if (!activeRegNo) return;
    setLoadingTable(true);
    try {
      const res = await api.getStudentAttendance({
        semesterId,
        registrationNumber: activeRegNo,
        status: statusFilter,
        search: debouncedSearch || undefined,
        sort: sortDir,
        pageSize,
        cursor: currentCursor,
      });
      setRecords(res.records);
      setTotalRecords(res.totalRecords);
      setPresentCount(res.presentCount ?? 0);
      setAbsentCount(res.absentCount ?? 0);
      setTotalPossibleHours(res.totalPossibleCreditHours ?? 0);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setRecords([]);
      setTotalRecords(0);
      setPresentCount(0);
      setAbsentCount(0);
      setError(err instanceof Error ? err.message : 'Failed to load attendance records.');
    } finally {
      setLoadingTable(false);
    }
  }, [semesterId, activeRegNo, statusFilter, debouncedSearch, sortDir, pageSize, currentCursor]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    void loadAttendance();
  }, [loadAttendance]);

  const selectedSemesterObj = semesterList.find((s) => s.semesterId === semesterId);
  const displaySemesterName =
    selectedSemesterObj?.semesterName ?? summary?.semester ?? policy.activeSemester;
  const displayStudentName =
    summary?.studentName || viewedStudentProfile?.studentName || 'Student';
  const displayRegNo = summary?.registrationNumber || activeRegNo || profile?.registrationNumber || '';
  const displayFacultyName =
    summary?.facultyName || viewedStudentProfile?.facultyName || '';
  const visibleRecords = records;
  const earnedCreditHours = summary?.totalCreditHoursEarned ?? 0;
  const totalCreditHoursConducted = Math.max(
    summary?.totalCreditHoursConducted ?? 0,
    totalPossibleHours,
    earnedCreditHours
  );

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
                {displayStudentName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted">
                <span>
                  Registration Number:{' '}
                  <span className="font-mono font-medium text-ink">{displayRegNo}</span>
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
                {showProfilePanel ? 'Hide Details' : 'Details'}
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

          {/* Check Any Registration Number Bar */}
          <form
            onSubmit={handleLookupRegNo}
            className="mt-5 flex flex-col gap-2.5 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="text-xs text-subtle">
              <span className="font-medium text-ink">Check any student&apos;s EXC hours:</span>{' '}
              Enter any VIT Registration Number below.
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <input
                type="text"
                aria-label="Enter VIT Registration Number to check"
                value={lookupInput}
                onChange={(e) => setLookupInput(e.target.value.toUpperCase())}
                placeholder="e.g., 25BBA0017"
                maxLength={12}
                spellCheck={false}
                className="input-field w-full py-1.5 font-mono text-xs uppercase sm:w-44"
              />
              <button type="submit" className="btn-primary shrink-0 px-3.5 py-1.5 text-xs">
                Check
              </button>
            </div>
          </form>

          {/* Student Details Panel */}
          {showProfilePanel && profile && (
            <div className="mt-5 border-t border-line pt-5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-subtle">
                  Student Details
                </h2>
                <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-medium text-forest-dark">
                  NSS EXC Roster
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-subtle">Student Name</dt>
                  <dd className="mt-0.5 font-medium text-ink">{displayStudentName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">VIT Registration Number</dt>
                  <dd className="mt-0.5 font-mono font-medium text-ink">{displayRegNo || '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-subtle">Assigned NSS Faculty</dt>
                  <dd className="mt-0.5 font-medium text-forest-dark">
                    {displayFacultyName || 'Not assigned yet'}
                  </dd>
                </div>
                {viewedStudentProfile?.programme && (
                  <div>
                    <dt className="text-xs text-subtle">Programme</dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {viewedStudentProfile.programme}
                    </dd>
                  </div>
                )}
                {viewedStudentProfile?.department && (
                  <div>
                    <dt className="text-xs text-subtle">School</dt>
                    <dd className="mt-0.5 font-medium text-ink">
                      {viewedStudentProfile.department}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-subtle">Signed-In VIT Account</dt>
                  <dd className="mt-0.5 font-mono text-xs font-medium text-muted">
                    {profile.email}
                  </dd>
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
                label="EXC Credit Hours"
                value={
                  <>
                    {formatCreditHours(earnedCreditHours)}{' '}
                    <span className="text-lg font-medium text-subtle">
                      / {formatCreditHours(totalCreditHoursConducted)} hrs
                    </span>
                  </>
                }
                helperText="Earned credit hours out of total semester credit hours"
                accent="forest"
              />
              <StatCard
                label="Events Attended"
                value={
                  <>
                    {summary?.eventsAttended ?? 0}{' '}
                    <span className="text-lg font-medium text-subtle">
                      / {summary?.totalEventsConducted ?? 0}
                    </span>
                  </>
                }
                helperText={
                  absentCount > 0
                    ? `${presentCount} Present · ${absentCount} Absent`
                    : 'Verified NSS events marked Present'
                }
                accent="forest"
              />
              <StatCard
                label="Published NSS Events"
                value={summary?.totalEventsConducted ?? 0}
                helperText={`Conducted in ${displaySemesterName}`}
              />
              <div className="card p-5">
                <p className="text-xs font-medium tracking-wide text-subtle">
                  Assigned NSS Faculty
                </p>
                <p
                  className="mt-2.5 truncate text-xl font-semibold tracking-tight text-ink"
                  title={displayFacultyName || 'Not Assigned Yet'}
                >
                  {displayFacultyName || 'Not Assigned'}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-subtle">
                  Your assigned NSS faculty coordinator
                </p>
              </div>
            </div>
          )}
        </section>

        {/* EXC Credit Hours Summary Banner */}
        {summary && (
          <section className="card-padded" aria-label="EXC credit hours summary">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-ink">EXC Credit Hours Summary</h2>
                <p className="mt-0.5 text-xs text-subtle">
                  Earned EXC credit hours divided by total published event credit hours in{' '}
                  {displaySemesterName}.
                </p>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-xl font-semibold text-forest">
                  {formatCreditHours(earnedCreditHours)} /{' '}
                  {formatCreditHours(totalCreditHoursConducted)} hrs
                </span>
                <span className="ml-2 text-xs text-subtle">
                  ({summary.eventsAttended} / {summary.totalEventsConducted} events attended)
                </span>
              </div>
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
                {displayFacultyName ? ` · Faculty: ${displayFacultyName}` : ''} · {presentCount}{' '}
                Present · {absentCount} Absent
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Segmented Filter: All / Present / Absent */}
              <div
                role="group"
                aria-label="Filter events by attendance status"
                className="inline-flex rounded-lg border border-line bg-canvas p-0.5 text-xs"
              >
                {(
                  [
                    { key: 'ALL', label: `All (${presentCount + absentCount})` },
                    { key: 'Present', label: `Present (${presentCount})` },
                    { key: 'Absent', label: `Absent (${absentCount})` },
                  ] as const
                ).map((tab) => {
                  const active = statusFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(tab.key);
                        setCursorStack([undefined]);
                      }}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        active
                          ? tab.key === 'Absent'
                            ? 'bg-danger text-white shadow-xs'
                            : 'bg-forest text-white shadow-xs'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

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
                title={
                  debouncedSearch
                    ? 'No matching events found'
                    : statusFilter === 'Absent'
                      ? 'No absent events'
                      : statusFilter === 'Present'
                        ? 'No attended events yet'
                        : 'No published events yet'
                }
                description={
                  debouncedSearch
                    ? `No NSS events matched "${debouncedSearch}".`
                    : statusFilter === 'Absent'
                      ? `You have not missed any published NSS events in ${displaySemesterName}.`
                      : `Published NSS events and your attendance records for ${displaySemesterName} will appear here once updated by NSS administrators.`
                }
                action={
                  debouncedSearch || statusFilter !== 'ALL' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setStatusFilter('ALL');
                        setCursorStack([undefined]);
                      }}
                      className="btn-secondary text-xs"
                    >
                      Show All Events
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
                  const isAbsent = record.attendanceStatus === 'Absent';
                  return (
                    <div
                      key={record.attendanceId}
                      className={`space-y-2 px-4 py-4 ${isAbsent ? 'bg-canvas/50' : ''}`}
                    >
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
                        <span
                          className={
                            isAbsent ? 'font-medium text-subtle' : 'font-semibold text-ink'
                          }
                        >
                          {isAbsent
                            ? `0 / ${formatCreditHours(record.eventCreditHours ?? 0)} hrs`
                            : `${formatCreditHours(record.creditHoursSnapshot)} / ${formatCreditHours(record.creditHoursSnapshot)} hrs`}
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
                      const isAbsent = record.attendanceStatus === 'Absent';
                      return (
                        <tr
                          key={record.attendanceId}
                          className={`transition-colors hover:bg-canvas/60 ${
                            isAbsent ? 'bg-canvas/40' : ''
                          }`}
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
                          <td
                            className={`whitespace-nowrap px-6 py-3.5 text-right ${
                              isAbsent ? 'font-medium text-subtle' : 'font-semibold text-ink'
                            }`}
                          >
                            {isAbsent
                              ? `0 / ${formatCreditHours(record.eventCreditHours ?? 0)}`
                              : `${formatCreditHours(record.creditHoursSnapshot)} / ${formatCreditHours(record.creditHoursSnapshot)}`}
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
                        Earned / Total EXC Credit Hours ({displaySemesterName})
                      </td>
                      <td className="whitespace-nowrap px-6 py-3.5 text-right text-forest">
                        {formatCreditHours(earnedCreditHours)} /{' '}
                        {formatCreditHours(totalCreditHoursConducted)} hrs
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

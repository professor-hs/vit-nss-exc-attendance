import { useCallback, useEffect, useState } from 'react';
import type { AdminDashboardData } from '@shared/types';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { IconDownload } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { StatCard } from '@/components/common/StatCard';
import { EventStatusBadge } from '@/components/common/StatusBadge';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatEventDate, triggerFileDownload } from '@/lib/format';

export function ReportsAnalyticsPage() {
  const { policy, semesters } = useAuth();

  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [eventId, setEventId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminDashboard({
        semesterId,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [semesterId, dateFrom, dateTo]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExport = async (
    type: 'complete' | 'event-wise' | 'student-wise' | 'credit-summary'
  ) => {
    setExportingType(type);
    setError(null);
    try {
      const { blob, filename } = await api.downloadExcelExport({
        type,
        semesterId,
        eventId: eventId !== 'ALL' ? eventId : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      });
      triggerFileDownload(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export Excel report.');
    } finally {
      setExportingType(null);
    }
  };

  const filteredEvents =
    data?.eventParticipation.filter((e) => eventId === 'ALL' || e.eventId === eventId) ?? [];

  const topEvent = [...filteredEvents].sort((a, b) => b.attendees - a.attendees)[0] ?? null;
  const semesterOptions = data?.semesters?.length ? data.semesters : semesters;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Reports &amp; Analytics
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Event, student, and semester participation reports generated from authorized backend
            queries. All Excel (.xlsx) exports are recorded in the audit log.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

        {/* Filters */}
        <div className="card-padded grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="reportSemester" className="label-text text-xs">
              Semester
            </label>
            <select
              id="reportSemester"
              value={semesterId}
              onChange={(e) => {
                setSemesterId(e.target.value);
                setEventId('ALL');
              }}
              className="input-field py-2 text-xs"
            >
              {semesterOptions.map((s) => (
                <option key={s.semesterId} value={s.semesterId}>
                  {s.semesterName}
                </option>
              ))}
              <option value="all">All Semesters</option>
            </select>
          </div>

          <div>
            <label htmlFor="reportEvent" className="label-text text-xs">
              Specific Event
            </label>
            <select
              id="reportEvent"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
              className="input-field py-2 text-xs"
            >
              <option value="ALL">All Events</option>
              {(data?.eventParticipation ?? []).map((e) => (
                <option key={e.eventId} value={e.eventId}>
                  {e.eventName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dateFrom" className="label-text text-xs">
              Date From
            </label>
            <input
              id="dateFrom"
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>

          <div>
            <label htmlFor="dateTo" className="label-text text-xs">
              Date To
            </label>
            <input
              id="dateTo"
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>
        </div>

        {/* Excel Export Actions */}
        <div className="card-padded space-y-3">
          <h2 className="text-sm font-semibold text-ink">Export Official Excel (.xlsx) Reports</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                type: 'complete' as const,
                label: 'Complete Attendance Sheet',
                desc: 'All Present student-event records (.xlsx)',
              },
              {
                type: 'event-wise' as const,
                label: 'Event Reports',
                desc: 'Attendees & credit hours per event (.xlsx)',
              },
              {
                type: 'student-wise' as const,
                label: 'Student Reports',
                desc: 'Total EXC credit hours & events attended (.xlsx)',
              },
              {
                type: 'credit-summary' as const,
                label: 'Credit-Hour Summary',
                desc: 'Cumulative EXC hours per student (.xlsx)',
              },
            ].map((item) => (
              <button
                key={item.type}
                type="button"
                disabled={exportingType !== null}
                onClick={() => void handleExport(item.type)}
                className="flex flex-col items-start rounded-lg border border-line bg-canvas p-3.5 text-left transition-colors hover:border-forest hover:bg-sage-soft disabled:opacity-50"
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-xs font-semibold text-ink">{item.label}</span>
                  <IconDownload className="h-3.5 w-3.5 text-forest" />
                </div>
                <span className="mt-1 text-[11px] text-subtle">
                  {exportingType === item.type ? 'Generating Excel…' : item.desc}
                </span>
              </button>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <LoadingScreen fullPage={false} message="Loading server-aggregated analytics…" />
        ) : data ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Eligible Events" value={data.stats.totalEventsConducted} />
              <StatCard
                label="Attendance Records"
                value={data.stats.totalAttendanceEntries.toLocaleString()}
                accent="forest"
              />
              <StatCard
                label="Total Event Credit Hours"
                value={`${formatCreditHours(data.stats.totalCreditHoursDistributed)} hrs`}
                helperText="Sum of credit hours across published events"
              />
              <StatCard
                label="Highest Participation"
                value={topEvent ? `${topEvent.attendees.toLocaleString()} students` : '—'}
                helperText={topEvent ? topEvent.eventName : 'No attendance uploaded yet'}
                accent="forest"
              />
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="card-padded">
                <h2 className="text-sm font-semibold text-ink">
                  EXC Credit Hours per Event
                </h2>
                <p className="mb-4 text-xs text-subtle">
                  Configured EXC credit hours for each NSS event
                </p>
                {filteredEvents.length === 0 ? (
                  <EmptyState
                    title="No event data for selected filters"
                    description="Adjust the semester or date range to inspect event analytics."
                  />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={filteredEvents.slice(0, 10).map((e) => ({
                          name: e.eventName.length > 16 ? `${e.eventName.slice(0, 16)}…` : e.eventName,
                          hours: e.creditHours,
                        }))}
                        margin={{ top: 8, right: 12, left: -12, bottom: 24 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4E7E1" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: '#5F665E' }}
                          interval={0}
                          angle={-18}
                          textAnchor="end"
                        />
                        <YAxis tick={{ fontSize: 11, fill: '#5F665E' }} />
                        <Tooltip formatter={(val: number) => [`${val} hrs`, 'Event Credit Hours']} />
                        <Bar dataKey="hours" fill="#286343" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="card-padded">
                <h2 className="text-sm font-semibold text-ink">
                  EXC Credit Hours Distribution
                </h2>
                <p className="mb-4 text-xs text-subtle">
                  Number of registered EXC students by credit hours earned
                </p>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.attendanceDistribution}
                      margin={{ top: 8, right: 12, left: -12, bottom: 16 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E4E7E1" />
                      <XAxis
                        dataKey="bucket"
                        tick={{ fontSize: 11, fill: '#5F665E' }}
                        interval={0}
                        angle={data.attendanceDistribution.length > 7 ? -25 : 0}
                        textAnchor={data.attendanceDistribution.length > 7 ? 'end' : 'middle'}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5F665E' }} />
                      <Tooltip formatter={(val: number) => [`${val} EXC students`, 'Students']} />
                      <Bar dataKey="count" fill="#1F4F35" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Event-wise Participation Report Table */}
            <div className="card overflow-hidden">
              <div className="border-b border-line px-6 py-4">
                <h2 className="text-sm font-semibold text-ink">Event Participation Report</h2>
              </div>
              {filteredEvents.length === 0 ? (
                <p className="p-6 text-center text-sm text-subtle">
                  No events match the active filters.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-sm">
                    <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                      <tr>
                        <th className="px-5 py-3">Event Name</th>
                        <th className="px-5 py-3">Date</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Attendees</th>
                        <th className="px-5 py-3 text-right">Credit Hrs / Student</th>
                        <th className="px-5 py-3 text-right">Total EXC Hours</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {filteredEvents.map((e) => (
                        <tr key={e.eventId} className="hover:bg-canvas/60">
                          <td className="px-5 py-3 font-medium text-ink">{e.eventName}</td>
                          <td className="px-5 py-3 text-muted">
                            {formatEventDate(e.eventDate)}
                          </td>
                          <td className="px-5 py-3">
                            <EventStatusBadge status={e.status} />
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-ink">
                            {e.attendees.toLocaleString()}
                          </td>
                          <td className="px-5 py-3 text-right text-muted">
                            {formatCreditHours(e.creditHours)} hrs
                          </td>
                          <td className="px-5 py-3 text-right font-semibold text-forest">
                            {formatCreditHours(e.totalHoursDistributed)} hrs
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </AdminLayout>
  );
}

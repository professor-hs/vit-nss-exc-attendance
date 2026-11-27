import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { hasAdminPermission } from '@shared/roles';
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
import { IconPlus, IconRefresh, IconUpload } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { StatCard } from '@/components/common/StatCard';
import { EventStatusBadge } from '@/components/common/StatusBadge';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatDateTime, formatEventDate } from '@/lib/format';

export function AdminDashboardPage() {
  const { policy, semesters, adminRole } = useAuth();
  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getAdminDashboard({
          semesterId,
          refresh: forceRefresh ? 1 : undefined,
        });
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load admin dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [semesterId]
  );

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const semesterOptions = data?.semesters?.length ? data.semesters : semesters;
  const canCreateEvents = hasAdminPermission(adminRole, 'manage_events');
  const canUploadAttendance = hasAdminPermission(adminRole, 'upload_attendance');

  const chartEvents = (data?.eventParticipation ?? [])
    .slice(0, 8)
    .reverse()
    .map((e) => ({
      name: e.eventName.length > 18 ? `${e.eventName.slice(0, 18)}…` : e.eventName,
      attendees: e.attendees,
      hours: e.totalHoursDistributed,
    }));

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header & Quick Actions */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Administrator Overview
            </h1>
            <p className="mt-1 text-sm text-subtle">
              Aggregated records for{' '}
              <span className="font-medium text-ink">
                {data?.semesterName ?? policy.activeSemester}
              </span>
              {data?.cachedAt && (
                <span className="ml-2 text-xs text-subtle">
                  · Synced {formatDateTime(data.cachedAt)}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter dashboard by semester"
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="input-field w-auto py-2 text-xs font-medium"
            >
              {semesterOptions.map((sem) => (
                <option key={sem.semesterId} value={sem.semesterId}>
                  {sem.semesterName} {sem.status === 'Active' ? '(Active)' : ''}
                </option>
              ))}
              <option value="all">All Semesters</option>
            </select>

            <button
              type="button"
              onClick={() => void loadDashboard(true)}
              className="btn-secondary px-3 py-2 text-xs"
            >
              <IconRefresh className="h-3.5 w-3.5" />
              Refresh
            </button>

            {canUploadAttendance && (
              <Link to="/admin/attendance-upload" className="btn-secondary px-3.5 py-2 text-xs">
                <IconUpload className="h-3.5 w-3.5" />
                Upload Attendance
              </Link>
            )}

            {canCreateEvents && (
              <Link to="/admin/events?new=1" className="btn-primary px-3.5 py-2 text-xs">
                <IconPlus className="h-3.5 w-3.5" />
                Add Event
              </Link>
            )}
          </div>
        </div>

        {error && (
          <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />
        )}

        {loading && !data ? (
          <LoadingScreen fullPage={false} message="Loading server-aggregated metrics…" />
        ) : data ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Total Registered Students"
                value={data.stats.totalRegisteredStudents.toLocaleString()}
                helperText={`EXC students registered in ${data.semesterName}`}
              />
              <StatCard
                label="Published Eligible Events"
                value={data.stats.totalEventsConducted}
                helperText={`${data.stats.totalEventsAll} total events in view`}
              />
              <StatCard
                label="Total Attendance Records"
                value={data.stats.totalAttendanceEntries.toLocaleString()}
                helperText="Verified Present records (EXC students)"
                accent="forest"
              />
              <StatCard
                label="EXC Credit Hours Recorded"
                value={`${formatCreditHours(data.stats.totalCreditHoursDistributed)} hrs`}
                helperText="Sum of credit hours across all published events"
                accent="forest"
              />
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="card-padded lg:col-span-7">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">Event Participation</h2>
                    <p className="text-xs text-subtle">
                      Registered EXC students marked Present per recent NSS event
                    </p>
                  </div>
                  <Link
                    to="/admin/reports"
                    className="text-xs font-medium text-forest hover:underline"
                  >
                    Full Reports →
                  </Link>
                </div>

                {chartEvents.length === 0 ? (
                  <EmptyState
                    title="No event participation data yet"
                    description="Create events and upload attendance to visualize participation."
                  />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={chartEvents}
                        margin={{ top: 8, right: 12, left: -12, bottom: 20 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E4E7E1" />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: '#5F665E' }}
                          interval={0}
                          angle={-18}
                          textAnchor="end"
                        />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5F665E' }} />
                        <Tooltip
                          contentStyle={{
                            borderRadius: '8px',
                            borderColor: '#E4E7E1',
                            fontSize: '12px',
                          }}
                          formatter={(value: number) => [`${value} EXC students`, 'Attended']}
                        />
                        <Bar dataKey="attendees" fill="#286343" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="card-padded lg:col-span-5">
                <div className="mb-4">
                  <h2 className="text-sm font-semibold text-ink">EXC Credit Hours Distribution</h2>
                  <p className="text-xs text-subtle">
                    Number of registered EXC students by total credit hours earned
                  </p>
                </div>

                {data.stats.totalRegisteredStudents === 0 ||
                data.attendanceDistribution.length === 0 ? (
                  <EmptyState
                    title="No EXC students registered"
                    description={`Upload the student Excel (.xlsx) roster for ${data.semesterName} in Faculties & Roster to view credit-hour distribution.`}
                  />
                ) : (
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
                        <Tooltip
                          contentStyle={{
                            borderRadius: '8px',
                            borderColor: '#E4E7E1',
                            fontSize: '12px',
                          }}
                          formatter={(value: number) => [`${value} EXC students`, 'Students']}
                        />
                        <Bar dataKey="count" fill="#1F4F35" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </div>

            {/* Recent Events & Recent Uploads */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-6 py-4">
                  <h2 className="text-sm font-semibold text-ink">Recent NSS Events</h2>
                  <Link
                    to="/admin/events"
                    className="text-xs font-medium text-forest hover:underline"
                  >
                    Manage all
                  </Link>
                </div>
                {data.recentEvents.length === 0 ? (
                  <div className="p-6 text-center text-sm text-subtle">No events created yet.</div>
                ) : (
                  <div className="divide-y divide-line">
                    {data.recentEvents.slice(0, 6).map((evt) => (
                      <div
                        key={evt.eventId}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-canvas/60"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">{evt.eventName}</p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {formatEventDate(evt.eventDate)} · {formatCreditHours(evt.creditHours)}{' '}
                            EXC hrs · {(evt.attendanceCount ?? 0).toLocaleString()} attended
                          </p>
                        </div>
                        <EventStatusBadge status={evt.status} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-6 py-4">
                  <h2 className="text-sm font-semibold text-ink">Recent Attendance Uploads</h2>
                  <Link
                    to="/admin/attendance-upload"
                    className="text-xs font-medium text-forest hover:underline"
                  >
                    New upload
                  </Link>
                </div>
                {data.recentUploads.length === 0 ? (
                  <div className="p-6 text-center text-sm text-subtle">
                    No attendance uploads recorded yet.
                  </div>
                ) : (
                  <div className="divide-y divide-line">
                    {data.recentUploads.slice(0, 6).map((up) => (
                      <div
                        key={up.uploadId}
                        className="flex items-center justify-between gap-3 px-6 py-3.5 hover:bg-canvas/60"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">
                            {up.eventName || up.eventId}
                          </p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {formatDateTime(up.timestamp)} · {up.source.toUpperCase()} ·{' '}
                            {up.completedBatches}/{up.totalBatches} batches
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-semibold text-forest">
                            +{up.totalAccepted.toLocaleString()} added
                          </p>
                          {up.failedCount > 0 && (
                            <p className="text-[11px] font-medium text-danger">
                              {up.failedCount} failed
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </AdminLayout>
  );
}

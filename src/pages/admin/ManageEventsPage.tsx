import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { hasAdminPermission } from '@shared/roles';
import type { NssEvent } from '@shared/types';
import { EVENT_CATEGORIES, EVENT_STATUSES } from '@shared/validation';
import { EventFormModal } from '@/components/admin/EventFormModal';
import { EventParticipantsModal } from '@/components/admin/EventParticipantsModal';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import { IconPlus, IconSearch } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { EventStatusBadge } from '@/components/common/StatusBadge';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatEventDate } from '@/lib/format';

export function ManageEventsPage() {
  const { policy, semesters, adminRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [events, setEvents] = useState<NssEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<NssEvent | null>(null);
  const [viewingEvent, setViewingEvent] = useState<NssEvent | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const canManage = hasAdminPermission(adminRole, 'manage_events');
  const canUpload = hasAdminPermission(adminRole, 'upload_attendance');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listEvents({
        semesterId: semesterId === 'all' ? undefined : semesterId,
      });
      setEvents(res.events);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events.');
    } finally {
      setLoading(false);
    }
  }, [semesterId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (searchParams.get('new') === '1' && canManage) {
      setEditingEvent(null);
      setModalOpen(true);
      searchParams.delete('new');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, canManage]);

  const handleArchiveAction = async (
    evt: NssEvent,
    action: 'archive' | 'restore' | 'delete'
  ) => {
    const markedCount = evt.attendanceCount ?? 0;
    const promptMsg =
      action === 'delete'
        ? markedCount > 0
          ? `Permanently delete "${evt.eventName}"?\n\nThis will also remove its ${markedCount.toLocaleString()} marked EXC attendance record(s) and deduct those credit hours from student summaries.`
          : `Permanently delete "${evt.eventName}"?`
        : action === 'archive'
          ? `Archive "${evt.eventName}"? Historical attendance will be preserved and semester summaries recalculated.`
          : `Restore "${evt.eventName}" to Published status and recalculate summaries?`;

    if (!window.confirm(promptMsg)) return;

    setActionBusyId(evt.eventId);
    setError(null);
    setSuccess(null);

    try {
      const res = await api.archiveEvent(evt.eventId, action);
      setSuccess(res.message);
      await loadEvents();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Event operation failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const filteredEvents = events.filter((evt) => {
    if (statusFilter !== 'ALL' && evt.status !== statusFilter) return false;
    if (categoryFilter !== 'ALL' && evt.category !== categoryFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        evt.eventName.toLowerCase().includes(q) ||
        (evt.venue ?? '').toLowerCase().includes(q) ||
        (evt.category ?? '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Events Management</h1>
            <p className="mt-1 text-sm text-subtle">
              Create, publish, complete, archive, and inspect NSS events across academic semesters.
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingEvent(null);
                setModalOpen(true);
              }}
              className="btn-primary"
            >
              <IconPlus className="h-4 w-4" />
              <span>Add Event</span>
            </button>
          )}
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {success && (
          <AlertBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
        )}

        {/* Filters */}
        <div className="card-padded flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              type="search"
              placeholder="Search event name, venue, or category…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field py-2 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by semester"
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
              className="input-field w-auto py-2 text-xs"
            >
              {semesters.map((sem) => (
                <option key={sem.semesterId} value={sem.semesterId}>
                  {sem.semesterName}
                </option>
              ))}
              <option value="all">All Semesters</option>
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="input-field w-auto py-2 text-xs"
            >
              <option value="ALL">All Categories</option>
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="input-field w-auto py-2 text-xs"
            >
              <option value="ALL">All Statuses</option>
              {EVENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Events Table */}
        <div className="card overflow-hidden">
          {loading ? (
            <LoadingScreen fullPage={false} message="Loading NSS events…" />
          ) : filteredEvents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No events found"
                description={
                  events.length === 0
                    ? 'Create your first NSS event for this semester to begin recording EXC attendance.'
                    : 'No events matched your active search or filters.'
                }
                action={
                  events.length === 0 && canManage ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEvent(null);
                        setModalOpen(true);
                      }}
                      className="btn-primary text-xs"
                    >
                      Add Event
                    </button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-line text-sm">
                <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                  <tr>
                    <th className="px-5 py-3">Event</th>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Category &amp; Venue</th>
                    <th className="px-5 py-3 text-right">EXC Hours</th>
                    <th
                      className="px-5 py-3 text-right"
                      title="Only EXC students registered in this semester are counted"
                    >
                      EXC Attended
                    </th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {filteredEvents.map((evt) => {
                    const busy = actionBusyId === evt.eventId;
                    return (
                      <tr key={evt.eventId} className="hover:bg-canvas/50">
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-ink">{evt.eventName}</p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {evt.semester}
                            {evt.eligibleForAttendance === false && ' · Non-eligible bonus'}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-muted">
                          <p>{formatEventDate(evt.eventDate)}</p>
                          {(evt.startTime || evt.endTime) && (
                            <p className="text-xs text-subtle">
                              {evt.startTime || '--:--'} – {evt.endTime || '--:--'}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-muted">
                          <p className="font-medium text-ink">{evt.category}</p>
                          <p className="text-subtle">{evt.venue || 'VIT Campus'}</p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-ink">
                          {formatCreditHours(evt.creditHours)} hrs
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          <button
                            type="button"
                            onClick={() => setViewingEvent(evt)}
                            className="font-medium text-forest underline-offset-2 hover:underline"
                          >
                            {(evt.attendanceCount ?? 0).toLocaleString()}
                          </button>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <EventStatusBadge status={evt.status} />
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right text-xs">
                          <div className="inline-flex items-center gap-2">
                            {canUpload && evt.status !== 'Archived' && (
                              <Link
                                to={`/admin/attendance-upload?eventId=${encodeURIComponent(
                                  evt.eventId
                                )}`}
                                className="rounded-md border border-sage-border bg-sage px-2.5 py-1 font-medium text-forest-dark hover:bg-sage-border/60"
                              >
                                Attendance
                              </Link>
                            )}

                            {canManage && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingEvent(evt);
                                    setModalOpen(true);
                                  }}
                                  className="rounded-md border border-line px-2.5 py-1 font-medium text-ink hover:bg-canvas"
                                >
                                  Edit
                                </button>

                                {evt.status === 'Archived' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleArchiveAction(evt, 'restore')}
                                    className="rounded-md border border-sage-border px-2.5 py-1 font-medium text-forest hover:bg-sage"
                                  >
                                    Restore
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleArchiveAction(evt, 'archive')}
                                    className="rounded-md border border-warning-border px-2.5 py-1 font-medium text-warning hover:bg-warning-bg"
                                  >
                                    Archive
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleArchiveAction(evt, 'delete')}
                                  className="rounded-md border border-danger-border px-2.5 py-1 font-medium text-danger hover:bg-danger-bg"
                                >
                                  Delete
                                </button>
                              </>
                            )}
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
      </div>

      <EventFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        editingEvent={editingEvent}
        defaultSemesterId={semesterId === 'all' ? policy.activeSemesterId : semesterId}
        semesters={semesters}
        onSaved={(_saved, message) => {
          setSuccess(message);
          void loadEvents();
        }}
      />

      <EventParticipantsModal
        event={viewingEvent}
        onClose={() => setViewingEvent(null)}
        onChanged={() => void loadEvents()}
      />
    </AdminLayout>
  );
}

import { useEffect, useState } from 'react';
import type { EventStatus, NssEvent, SemesterRecord } from '@shared/types';
import {
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  validateEventPayload,
} from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { Modal } from '@/components/common/Modal';
import { api } from '@/lib/api';

interface EventFormModalProps {
  open: boolean;
  onClose: () => void;
  editingEvent: NssEvent | null;
  defaultSemesterId: string;
  semesters: SemesterRecord[];
  onSaved: (event: NssEvent, message: string) => void;
}

export function EventFormModal({
  open,
  onClose,
  editingEvent,
  defaultSemesterId,
  semesters,
  onSaved,
}: EventFormModalProps) {
  const [eventName, setEventName] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [venue, setVenue] = useState('');
  const [category, setCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [semesterId, setSemesterId] = useState(defaultSemesterId);
  const [creditHours, setCreditHours] = useState('2');
  const [eligibleForAttendance, setEligibleForAttendance] = useState(true);
  const [status, setStatus] = useState<EventStatus>('Published');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingEvent) {
      setEventName(editingEvent.eventName);
      setDescription(editingEvent.description || '');
      setEventDate(editingEvent.eventDate);
      setStartTime(editingEvent.startTime || '');
      setEndTime(editingEvent.endTime || '');
      setVenue(editingEvent.venue || '');
      setCategory(editingEvent.category || EVENT_CATEGORIES[0]);
      setSemesterId(editingEvent.semesterId || defaultSemesterId);
      setCreditHours(String(editingEvent.creditHours));
      setEligibleForAttendance(editingEvent.eligibleForAttendance !== false);
      setStatus(editingEvent.status);
      setNotes(editingEvent.notes || '');
    } else {
      setEventName('');
      setDescription('');
      setEventDate(new Date().toISOString().slice(0, 10));
      setStartTime('');
      setEndTime('');
      setVenue('');
      setCategory(EVENT_CATEGORIES[0]);
      setSemesterId(defaultSemesterId);
      setCreditHours('2');
      setEligibleForAttendance(true);
      setStatus('Published');
      setNotes('');
    }
  }, [open, editingEvent, defaultSemesterId]);

  const handleSubmit = async (targetStatus?: EventStatus) => {
    const resolvedStatus = targetStatus ?? status;
    const selectedSem = semesters.find((s) => s.semesterId === semesterId);

    const payload = {
      eventName,
      description,
      eventDate,
      startTime,
      endTime,
      venue,
      category,
      semesterId,
      semester: selectedSem?.semesterName ?? 'Fall Semester 2026–27',
      creditHours: Number(creditHours),
      eligibleForAttendance,
      status: resolvedStatus,
      notes,
    };

    const validation = validateEventPayload(payload);
    if (!validation.valid) {
      setError(validation.errors.join(' '));
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      if (editingEvent) {
        const res = await api.updateEvent(editingEvent.eventId, payload);
        onSaved(res.event, res.message);
      } else {
        const res = await api.createEvent(payload);
        onSaved(res.event, res.message);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save event.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingEvent ? 'Edit NSS Event' : 'Create NSS Event'}
      subtitle={
        editingEvent
          ? `Event ID: ${editingEvent.eventId}`
          : 'Define event schedule, semester, and authoritative EXC credit hours.'
      }
      size="lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        className="space-y-4"
      >
        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

        <div>
          <label htmlFor="eventName" className="label-text">
            Event Name <span className="text-danger">*</span>
          </label>
          <input
            id="eventName"
            type="text"
            className="input-field"
            placeholder="e.g., Blood Donation Camp"
            value={eventName}
            onChange={(e) => setEventName(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="eventDesc" className="label-text">
            Event Description
          </label>
          <textarea
            id="eventDesc"
            rows={3}
            className="input-field"
            placeholder="Scope, activities, and student participation details…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="eventDate" className="label-text">
              Event Date <span className="text-danger">*</span>
            </label>
            <input
              id="eventDate"
              type="date"
              className="input-field"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="startTime" className="label-text">
              Start Time
            </label>
            <input
              id="startTime"
              type="time"
              className="input-field"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="endTime" className="label-text">
              End Time
            </label>
            <input
              id="endTime"
              type="time"
              className="input-field"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="venue" className="label-text">
              Venue
            </label>
            <input
              id="venue"
              type="text"
              className="input-field"
              placeholder="e.g., Anna Auditorium"
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
            />
          </div>

          <div>
            <label htmlFor="category" className="label-text">
              Event Category
            </label>
            <select
              id="category"
              className="input-field"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {EVENT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="creditHours" className="label-text">
              EXC Credit Hours <span className="text-danger">*</span>
            </label>
            <input
              id="creditHours"
              type="number"
              min="0.5"
              max="100"
              step="0.5"
              className="input-field"
              value={creditHours}
              onChange={(e) => setCreditHours(e.target.value)}
              required
            />
          </div>

          <div>
            <label htmlFor="semesterId" className="label-text">
              Semester <span className="text-danger">*</span>
            </label>
            <select
              id="semesterId"
              className="input-field"
              value={semesterId}
              onChange={(e) => setSemesterId(e.target.value)}
            >
              {semesters.map((sem) => (
                <option key={sem.semesterId} value={sem.semesterId}>
                  {sem.semesterName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="status" className="label-text">
              Event Status
            </label>
            <select
              id="status"
              className="input-field"
              value={status}
              onChange={(e) => setStatus(e.target.value as EventStatus)}
            >
              {EVENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-start gap-2.5 rounded-lg border border-line bg-canvas p-3 text-xs text-muted">
          <input
            type="checkbox"
            checked={eligibleForAttendance}
            onChange={(e) => setEligibleForAttendance(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-line text-forest focus:ring-forest"
          />
          <span>
            <strong className="font-semibold text-ink">Eligible for EXC Attendance Percentage</strong>
            <span className="mt-0.5 block text-subtle">
              Include this event in the semester eligible event count denominator.
            </span>
          </span>
        </label>

        <div>
          <label htmlFor="notes" className="label-text">
            Additional Notes
          </label>
          <textarea
            id="notes"
            rows={2}
            className="input-field"
            placeholder="Coordinator remarks or reference notes…"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary"
            disabled={submitting}
          >
            Cancel
          </button>

          {editingEvent ? (
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Saving Changes…' : 'Save Changes'}
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleSubmit('Draft')}
                className="btn-secondary"
                disabled={submitting}
              >
                {submitting ? 'Saving…' : 'Save Draft'}
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit('Published')}
                className="btn-primary"
                disabled={submitting}
              >
                {submitting ? 'Publishing…' : 'Publish Event'}
              </button>
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}

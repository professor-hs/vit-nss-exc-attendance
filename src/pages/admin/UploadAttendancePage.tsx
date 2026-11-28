import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import type {
  AttendanceUploadLog,
  AttendanceUploadPreview,
  NssEvent,
  SemesterRecord,
} from '@shared/types';
import { parseManualRegistrationNumbers } from '@shared/validation';
import { MarkedAttendancePanel } from '@/components/admin/MarkedAttendancePanel';
import { AlertBanner } from '@/components/common/AlertBanner';
import {
  IconCheck,
  IconDownload,
  IconRefresh,
  IconSpinner,
  IconUpload,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { EventStatusBadge } from '@/components/common/StatusBadge';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { downloadExcelTemplate, parseExcelFile } from '@/lib/excel';
import { firestoreDb } from '@/lib/firebase';
import {
  formatCreditHours,
  formatDateTime,
  formatEventDate,
} from '@/lib/format';

export function UploadAttendancePage() {
  const { policy, semesters: initialSemesters } = useAuth();
  const [searchParams] = useSearchParams();
  const initializedFromQueryRef = useRef(false);

  const [semesters, setSemesters] = useState<SemesterRecord[]>(initialSemesters);
  const [selectedSemesterId, setSelectedSemesterId] = useState(
    policy.activeSemesterId || 'fall_2026_27'
  );
  const [events, setEvents] = useState<NssEvent[]>([]);
  const [recentUploads, setRecentUploads] = useState<AttendanceUploadLog[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState('');

  const [method, setMethod] = useState<'csv' | 'manual' | 'marked'>('csv');
  const [markedRefreshKey, setMarkedRefreshKey] = useState(0);
  const [manualText, setManualText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRegNos, setCsvRegNos] = useState<string[]>([]);

  const [preview, setPreview] = useState<AttendanceUploadPreview | null>(null);
  const [activeJob, setActiveJob] = useState<AttendanceUploadLog | null>(null);
  const [historyTab, setHistoryTab] = useState<'events' | 'logs'>('events');
  const [processingBatchIndex, setProcessingBatchIndex] = useState<number | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [runningJob, setRunningJob] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInitialData = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const [eventsRes, uploadsRes] = await Promise.all([
        api.listEvents(),
        api.getUploadStatus({ semesterId: selectedSemesterId }),
      ]);
      const activeEvents = eventsRes.events.filter((e) => e.status !== 'Archived');
      setEvents(activeEvents);
      setRecentUploads(uploadsRes.uploads ?? []);
      if (initialSemesters.length > 0) {
        setSemesters(initialSemesters);
      }

      const queryEventId = searchParams.get('eventId');
      if (!initializedFromQueryRef.current && queryEventId) {
        const matched = activeEvents.find((e) => e.eventId === queryEventId);
        if (matched) {
          initializedFromQueryRef.current = true;
          setSelectedSemesterId(matched.semesterId || policy.activeSemesterId || 'fall_2026_27');
          setSelectedEventId(matched.eventId);
          return;
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load events.');
    } finally {
      setLoadingEvents(false);
    }
  }, [searchParams, policy.activeSemesterId, initialSemesters, selectedSemesterId]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  const semesterEvents = events.filter(
    (e) => (e.semesterId || 'fall_2026_27').toLowerCase() === selectedSemesterId
  );

  // Keep selectedEventId synced whenever the selected semester or events list changes
  useEffect(() => {
    if (loadingEvents) return;
    if (semesterEvents.length === 0) {
      if (selectedEventId !== '') setSelectedEventId('');
      return;
    }
    if (!semesterEvents.some((e) => e.eventId === selectedEventId)) {
      setSelectedEventId(semesterEvents[0].eventId);
    }
  }, [loadingEvents, selectedSemesterId, semesterEvents, selectedEventId]);

  const semesterUploads = recentUploads.filter(
    (u) => (u.semesterId || 'fall_2026_27').toLowerCase() === selectedSemesterId
  );

  // Build complete list of ALL events in the selected semester whose attendance has been updated
  // (includes every event with marked EXC students AND every event with a submitted upload log, e.g. 0 EXC)
  const uploadsByEventId = new Map<string, AttendanceUploadLog[]>();
  semesterUploads.forEach((job) => {
    if (!job.eventId) return;
    const list = uploadsByEventId.get(job.eventId) ?? [];
    list.push(job);
    uploadsByEventId.set(job.eventId, list);
  });

  const updatedEventsList = semesterEvents
    .filter(
      (evt) => (evt.attendanceCount ?? 0) > 0 || (uploadsByEventId.get(evt.eventId)?.length ?? 0) > 0
    )
    .map((evt) => {
      const logs = uploadsByEventId.get(evt.eventId) ?? [];
      const latestLog = logs[0] ?? null;
      const hasFailed = logs.some((l) => (l.failedBatches?.length ?? 0) > 0);
      return {
        event: evt,
        uploadCount: logs.length,
        latestTimestamp: latestLog?.timestamp || evt.updatedAt || '',
        latestStatus: latestLog?.uploadStatus ?? 'completed',
        latestSubmitted: latestLog?.totalSubmitted ?? evt.attendanceCount ?? 0,
        hasFailed,
      };
    })
    .sort((a, b) => {
      const dateCmp = (b.event.eventDate || '').localeCompare(a.event.eventDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.latestTimestamp || '').localeCompare(a.latestTimestamp || '');
    });

  // Targeted real-time listener ONLY on the active upload job document
  useEffect(() => {
    if (!activeJob?.uploadId || !firestoreDb) return;
    const isTerminal =
      activeJob.uploadStatus === 'completed' ||
      activeJob.uploadStatus === 'completed_with_errors' ||
      activeJob.uploadStatus === 'failed';
    if (isTerminal) return;

    const unsubscribe = onSnapshot(
      doc(firestoreDb, 'attendanceUploads', activeJob.uploadId),
      (snap) => {
        if (snap.exists()) {
          setActiveJob({
            ...(snap.data() as AttendanceUploadLog),
            uploadId: snap.id,
          });
        }
      },
      () => undefined
    );

    return () => unsubscribe();
  }, [activeJob?.uploadId, activeJob?.uploadStatus]);

  const selectedEvent = semesterEvents.find((e) => e.eventId === selectedEventId) ?? null;
  const selectedSemesterObj = semesters.find((s) => s.semesterId === selectedSemesterId) ?? null;

  const getCurrentRegistrationNumbers = (): string[] =>
    method === 'manual' ? parseManualRegistrationNumbers(manualText) : csvRegNos;

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPreview(null);
    setActiveJob(null);
    setError(null);

    if (!file) {
      setCsvFileName('');
      setCsvRegNos([]);
      return;
    }

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setError('Please upload a valid Excel workbook (.xlsx or .xls) containing a Register No column.');
      return;
    }

    setCsvFileName(file.name);

    try {
      const { headers, rows } = await parseExcelFile(file);
      const regColumn = headers.find(
        (h) =>
          h === 'register no' ||
          h === 'register number' ||
          h === 'registration number' ||
          h === 'registration no' ||
          h === 'reg no' ||
          h === 'regno' ||
          h.includes('register')
      );

      if (!regColumn) {
        setError('Excel file must include a header column named "Register No".');
        setCsvRegNos([]);
        return;
      }

      const extracted = rows
        .map((row) => String(row[regColumn] ?? '').trim())
        .filter((val) => val.length > 0);

      if (extracted.length === 0) {
        setError('No register numbers were found in the uploaded Excel file.');
        setCsvRegNos([]);
        return;
      }

      setCsvRegNos(extracted);
    } catch (parseErr) {
      setError(
        `Failed to parse Excel file: ${parseErr instanceof Error ? parseErr.message : 'Invalid file'}`
      );
      setCsvRegNos([]);
    }
  };

  const handlePreview = async () => {
    setError(null);
    setActiveJob(null);

    if (!selectedEventId) {
      setError('Please select an NSS event first.');
      return;
    }

    const list = getCurrentRegistrationNumbers();
    if (list.length === 0) {
      setError(
        method === 'manual'
          ? 'Please enter at least one student registration number.'
          : 'Please upload an Excel (.xlsx) file containing student Register Numbers.'
      );
      return;
    }

    const uploadSource: 'csv' | 'manual' = method === 'manual' ? 'manual' : 'csv';
    setPreviewing(true);
    try {
      const result = await api.previewAttendanceUpload({
        eventId: selectedEventId,
        registrationNumbers: list,
        source: uploadSource,
      });
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to validate attendance list.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleConfirmUpload = async () => {
    if (!preview || !selectedEventId) return;

    const list = getCurrentRegistrationNumbers();
    const uploadSource: 'csv' | 'manual' = method === 'manual' ? 'manual' : 'csv';
    setRunningJob(true);
    setError(null);

    try {
      const initRes = await api.initAttendanceUploadJob({
        eventId: selectedEventId,
        registrationNumbers: list,
        source: uploadSource,
      });

      let latestJob = initRes.uploadJob;
      setActiveJob(latestJob);
      setPreview(null);

      for (let batchIndex = 0; batchIndex < latestJob.totalBatches; batchIndex += 1) {
        setProcessingBatchIndex(batchIndex);
        try {
          const stepRes = await api.processAttendanceBatch({
            uploadId: latestJob.uploadId,
            batchIndex,
          });
          latestJob = stepRes.uploadJob;
          setActiveJob(latestJob);
        } catch (batchErr) {
          console.error(`[BulkUpload] Batch #${batchIndex} failed:`, batchErr);
        }
      }

      setProcessingBatchIndex(null);
      setManualText('');
      setCsvFileName('');
      setCsvRegNos([]);
      setMarkedRefreshKey((k) => k + 1);
      await loadInitialData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to execute bulk attendance upload.');
    } finally {
      setRunningJob(false);
      setProcessingBatchIndex(null);
    }
  };

  const handleSubmitZeroAttendance = async () => {
    if (!selectedEvent) return;
    const confirmed = window.confirm(
      `Submit attendance for "${selectedEvent.eventName}" as 0 EXC students attended?\n\nThis records a completed 0-EXC attendance submission for this event.`
    );
    if (!confirmed) return;

    setRunningJob(true);
    setError(null);
    setPreview(null);
    try {
      const res = await api.submitZeroAttendance(selectedEvent.eventId);
      setActiveJob(res.uploadJob);
      setManualText('');
      setCsvFileName('');
      setCsvRegNos([]);
      await loadInitialData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to submit 0 EXC attendance.'
      );
    } finally {
      setRunningJob(false);
    }
  };

  const handleRetryFailedBatches = async (uploadId: string) => {
    setRetrying(true);
    setError(null);
    try {
      const res = await api.retryFailedAttendanceBatches(uploadId);
      setActiveJob(res.uploadJob);
      await loadInitialData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to retry failed batches.');
    } finally {
      setRetrying(false);
    }
  };

  const handleDownloadSampleExcel = () => {
    downloadExcelTemplate({
      sheetName: 'Attendance',
      headers: ['Programme', 'Register No', 'Name', 'School'],
      rows: [
        ['B.Tech - CSE', '23BCE0001', 'Sample Student One', 'SCOPE'],
        ['M.Tech Integrated', '23MID0283', 'Sample Student Two', 'SCOPE'],
      ],
      filename: 'nss-attendance-template.xlsx',
    });
  };

  const progressPercent =
    activeJob && activeJob.totalBatches > 0
      ? Math.round((activeJob.completedBatches / activeJob.totalBatches) * 100)
      : activeJob?.uploadStatus === 'completed'
        ? 100
        : 0;

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Attendance Management
          </h1>
          <p className="mt-1 text-sm text-subtle">
            Record manual attendance or upload Excel (.xlsx) files for 2,000+ students in
            idempotent, retryable atomic batches below Firestore&rsquo;s 500-write limit.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

        {/* Live Bulk Upload Progress & Final Summary */}
        {activeJob && (
          <div className="card-padded space-y-4 border-sage-border bg-sage-soft">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  {activeJob.uploadStatus === 'completed'
                    ? activeJob.totalAccepted === 0
                      ? 'Attendance submitted — 0 EXC students attended.'
                      : 'Attendance uploaded successfully.'
                    : activeJob.uploadStatus === 'completed_with_errors'
                      ? 'Upload partially completed — failed batches can be retried safely.'
                      : activeJob.uploadStatus === 'failed'
                        ? 'Upload failed — retry safe batches below.'
                        : `Processing batch ${(processingBatchIndex ?? activeJob.completedBatches) + 1} of ${activeJob.totalBatches}…`}
                </h2>
                <p className="mt-0.5 text-xs text-muted">
                  Event: <strong>{activeJob.eventName}</strong> · Job{' '}
                  <span className="font-mono">{activeJob.uploadId}</span> ·{' '}
                  {activeJob.completedBatches}/{activeJob.totalBatches} batches complete
                </p>
              </div>

              {(activeJob.failedBatches?.length ?? 0) > 0 && !runningJob && (
                <button
                  type="button"
                  onClick={() => void handleRetryFailedBatches(activeJob.uploadId)}
                  disabled={retrying}
                  className="btn-primary text-xs"
                >
                  <IconRefresh className="h-3.5 w-3.5" />
                  {retrying
                    ? 'Retrying…'
                    : `Retry ${activeJob.failedBatches.length} Failed Batch(es)`}
                </button>
              )}
            </div>

            <div>
              <div className="mb-1 flex justify-between text-xs text-muted">
                <span>Batch Progress</span>
                <span className="font-medium text-ink">{progressPercent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full bg-forest transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { label: 'Submitted', val: activeJob.totalSubmitted, tone: 'text-ink' },
                { label: 'EXC Recorded', val: activeJob.totalAccepted, tone: 'text-forest' },
                { label: 'Already Marked', val: activeJob.alreadyExistingCount, tone: 'text-muted' },
                {
                  label: 'Non-EXC / Invalid',
                  val: activeJob.invalidCount + activeJob.notInRosterCount,
                  tone: 'text-danger',
                },
                { label: 'Duplicates', val: activeJob.duplicateCount, tone: 'text-warning' },
                { label: 'Failed', val: activeJob.failedCount, tone: 'text-danger' },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-line bg-surface p-3">
                  <p className="text-[11px] font-medium text-subtle">{m.label}</p>
                  <p className={`mt-1 text-lg font-semibold ${m.tone}`}>
                    {m.val.toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {loadingEvents ? (
          <LoadingScreen fullPage={false} message="Loading NSS events…" />
        ) : (
          <>
            {/* Semester & Event Selector */}
            <div className="card-padded space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="md:col-span-4">
                  <label htmlFor="attendanceSemesterSelector" className="label-text">
                    1. Select Semester
                  </label>
                  <select
                    id="attendanceSemesterSelector"
                    value={selectedSemesterId}
                    onChange={(e) => {
                      setSelectedSemesterId(e.target.value);
                      setPreview(null);
                      setActiveJob(null);
                      setCsvFileName('');
                      setCsvRegNos([]);
                      setManualText('');
                      setError(null);
                    }}
                    disabled={runningJob}
                    className="input-field font-medium"
                  >
                    {semesters.map((sem) => (
                      <option key={sem.semesterId} value={sem.semesterId}>
                        {sem.semesterName} {sem.status === 'Active' ? '(Active)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-8">
                  <label htmlFor="eventSelector" className="label-text">
                    2. Select NSS Event
                  </label>
                  <select
                    id="eventSelector"
                    value={selectedEventId}
                    onChange={(e) => {
                      setSelectedEventId(e.target.value);
                      setPreview(null);
                    }}
                    disabled={runningJob || semesterEvents.length === 0}
                    className="input-field font-medium disabled:opacity-60"
                  >
                    {semesterEvents.length === 0 ? (
                      <option value="">
                        No events created in {selectedSemesterObj?.semesterName ?? selectedSemesterId}
                      </option>
                    ) : (
                      semesterEvents.map((evt) => (
                        <option key={evt.eventId} value={evt.eventId}>
                          {evt.eventName} — {formatEventDate(evt.eventDate)} ({evt.creditHours} EXC
                          hrs)
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {semesterEvents.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border bg-warning-bg px-4 py-3 text-xs text-warning">
                  <span>
                    No active events found for{' '}
                    <strong>{selectedSemesterObj?.semesterName ?? selectedSemesterId}</strong>.
                    Create an event for this semester before uploading attendance.
                  </span>
                  <Link
                    to="/admin/events?new=1"
                    className="rounded-md border border-warning-border bg-surface px-2.5 py-1 font-medium text-ink hover:bg-canvas"
                  >
                    + Create Event
                  </Link>
                </div>
              )}

              {selectedEvent && (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-line bg-canvas p-4 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-xs text-subtle">Event Name</p>
                    <p className="mt-0.5 font-medium text-ink">{selectedEvent.eventName}</p>
                  </div>
                  <div>
                    <p className="text-xs text-subtle">Date &amp; Semester</p>
                    <p className="mt-0.5 font-medium text-ink">
                      {formatEventDate(selectedEvent.eventDate)}
                    </p>
                    <p className="text-xs text-subtle">{selectedEvent.semester}</p>
                  </div>
                  <div>
                    <p className="text-xs text-subtle">EXC Credit Hours</p>
                    <p className="mt-0.5 font-semibold text-forest">
                      {formatCreditHours(selectedEvent.creditHours)} hrs
                    </p>
                  </div>
                  <div className="flex flex-col items-start sm:items-end">
                    <p className="text-xs text-subtle">Status</p>
                    <div className="mt-1 flex items-center gap-2">
                      <EventStatusBadge status={selectedEvent.status} />
                      <button
                        type="button"
                        onClick={() => {
                          setMethod('marked');
                          setPreview(null);
                        }}
                        className="text-xs font-medium text-forest underline-offset-2 hover:underline"
                        title="View or remove marked EXC attendance for this event"
                      >
                        {(selectedEvent.attendanceCount ?? 0).toLocaleString()} EXC marked
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Method Selector & Input */}
            <div className="card-padded space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div className="inline-flex flex-wrap rounded-lg border border-line bg-canvas p-1">
                  <button
                    type="button"
                    disabled={runningJob}
                    onClick={() => {
                      setMethod('csv');
                      setPreview(null);
                    }}
                    className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${
                      method === 'csv'
                        ? 'bg-surface text-ink shadow-card'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Method B: Excel (.xlsx) Upload
                  </button>
                  <button
                    type="button"
                    disabled={runningJob}
                    onClick={() => {
                      setMethod('manual');
                      setPreview(null);
                    }}
                    className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors ${
                      method === 'manual'
                        ? 'bg-surface text-ink shadow-card'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Method A: Manual Entry
                  </button>
                  <button
                    type="button"
                    disabled={runningJob || !selectedEvent}
                    onClick={() => {
                      setMethod('marked');
                      setPreview(null);
                    }}
                    className={`rounded-md px-4 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                      method === 'marked'
                        ? 'bg-surface text-ink shadow-card'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Marked Attendance
                    {selectedEvent
                      ? ` (${(selectedEvent.attendanceCount ?? 0).toLocaleString()})`
                      : ''}
                  </button>
                </div>

                {method === 'csv' && (
                  <button
                    type="button"
                    onClick={handleDownloadSampleExcel}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <IconDownload className="h-3.5 w-3.5" />
                    Download Excel Template (.xlsx)
                  </button>
                )}
              </div>

              {method === 'marked' ? (
                selectedEvent ? (
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-ink">
                        Marked EXC Attendance · {selectedEvent.eventName}
                      </h3>
                      <p className="mt-0.5 text-xs text-subtle">
                        Inspect students marked Present for this event, or remove individual,
                        selected, or all marked attendance records. Removing attendance
                        automatically deducts the event&rsquo;s credit hours from the
                        student&rsquo;s summary without removing them from the roster.
                      </p>
                    </div>
                    <MarkedAttendancePanel
                      event={selectedEvent}
                      refreshSignal={markedRefreshKey}
                      onAttendanceChanged={(remainingCount) => {
                        setEvents((prev) =>
                          prev.map((evt) =>
                            evt.eventId === selectedEvent.eventId
                              ? { ...evt, attendanceCount: remainingCount }
                              : evt
                          )
                        );
                      }}
                    />
                  </div>
                ) : (
                  <p className="text-xs text-subtle">
                    Select an NSS event above to view or remove marked attendance.
                  </p>
                )
              ) : method === 'manual' ? (
                <div>
                  <label htmlFor="manualRegInput" className="label-text">
                    Student Register Numbers
                  </label>
                  <p className="mb-2 text-xs text-subtle">
                    Enter one register number per line, comma-separated, or pasted from Excel.
                    Student roster names will be shown for confirmation before saving.
                  </p>
                  <textarea
                    id="manualRegInput"
                    rows={7}
                    disabled={runningJob}
                    value={manualText}
                    onChange={(e) => {
                      setManualText(e.target.value);
                      setPreview(null);
                    }}
                    placeholder={'23MID0001\n23MID0002\n23MID0003'}
                    className="input-field font-mono text-sm uppercase"
                  />
                  <p className="mt-1.5 text-xs text-subtle">
                    Detected entries:{' '}
                    <strong className="text-ink">
                      {parseManualRegistrationNumbers(manualText).length.toLocaleString()}
                    </strong>
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <label
                    htmlFor="excelUploadInput"
                    className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas px-6 py-10 text-center transition-colors hover:border-forest hover:bg-sage-soft"
                  >
                    <IconUpload className="h-6 w-6 text-forest" />
                    <p className="mt-3 text-sm font-medium text-ink">
                      {csvFileName || 'Select attendance Excel file (.xlsx / .xls)'}
                    </p>
                    <p className="mt-1 text-xs text-subtle">
                      Reads column <code className="font-mono text-ink">Register No</code>{' '}
                      (accepts your <code className="font-mono text-ink">Programme, Register No, Name, School</code> Excel sheet)
                    </p>
                    <input
                      id="excelUploadInput"
                      type="file"
                      accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                      disabled={runningJob}
                      onChange={(e) => void handleExcelFileChange(e)}
                      className="sr-only"
                    />
                  </label>

                  {csvRegNos.length > 0 && (
                    <p className="text-xs font-medium text-forest">
                      Parsed {csvRegNos.length.toLocaleString()} registration numbers from{' '}
                      {csvFileName}.
                    </p>
                  )}
                </div>
              )}

              {method !== 'marked' && (
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handlePreview()}
                    disabled={previewing || runningJob || !selectedEventId}
                    className="btn-primary"
                  >
                    {previewing ? (
                      <>
                        <IconSpinner className="h-4 w-4" />
                        Validating against Roster…
                      </>
                    ) : (
                      <span>Validate &amp; Preview</span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSubmitZeroAttendance()}
                    disabled={previewing || runningJob || !selectedEventId}
                    className="btn-secondary"
                    title="Submit this event's attendance as 0 EXC students attended"
                  >
                    Submit as 0 EXC
                  </button>
                  {preview && (
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="btn-secondary"
                      disabled={runningJob}
                    >
                      Clear Preview
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Preview & Confirmation */}
            {preview && (
              <div className="card-padded space-y-5">
                <div className="border-b border-line pb-4">
                  <h2 className="text-base font-semibold text-ink">
                    Upload Validation Preview · {preview.semesterName}
                  </h2>
                  <p className="mt-0.5 text-xs text-subtle">
                    Only EXC students registered in <strong>{preview.semesterName}</strong> are
                    counted and recorded. Non-EXC attendees or students from other semesters are
                    automatically excluded.{' '}
                    {preview.validCount === 0 ? (
                      <>
                        No new EXC students matched — click{' '}
                        <strong>Confirm &amp; Submit (0 EXC)</strong> to record 0 EXC attendance
                        for this event.
                      </>
                    ) : (
                      <>
                        Will write across <strong>{preview.estimatedBatches}</strong> safe atomic
                        batch(es).
                      </>
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { label: 'Submitted', val: preview.totalSubmitted, tone: 'text-ink' },
                    { label: 'EXC Matched', val: preview.validCount, tone: 'text-forest' },
                    { label: 'Duplicates', val: preview.duplicateCount, tone: 'text-warning' },
                    { label: 'Invalid', val: preview.invalidCount, tone: 'text-danger' },
                    { label: 'Non-EXC / Other Sem', val: preview.notInRosterCount, tone: 'text-danger' },
                    { label: 'Already Marked', val: preview.alreadyMarkedCount, tone: 'text-muted' },
                  ].map((s) => (
                    <div key={s.label} className="rounded-lg border border-line bg-canvas p-3">
                      <p className="text-[11px] text-subtle">{s.label}</p>
                      <p className={`mt-1 text-xl font-semibold ${s.tone}`}>
                        {s.val.toLocaleString()}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Valid Student Confirmation List (especially helpful for Manual Entry) */}
                {preview.validStudentPreview && preview.validStudentPreview.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-ink">
                      Verified Students Ready to Mark ({preview.validCount.toLocaleString()}
                      {preview.validCount > preview.validStudentPreview.length
                        ? `, showing first ${preview.validStudentPreview.length}`
                        : ''}
                      )
                    </p>
                    <div className="max-h-52 overflow-y-auto rounded-lg border border-line">
                      <table className="min-w-full divide-y divide-line text-xs">
                        <thead className="sticky top-0 bg-canvas text-left font-medium text-subtle">
                          <tr>
                            <th className="px-4 py-2">Reg No</th>
                            <th className="px-4 py-2">Student Name</th>
                            <th className="px-4 py-2">Institutional Email</th>
                            <th className="px-4 py-2">Department</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line bg-surface">
                          {preview.validStudentPreview.map((stu) => (
                            <tr key={stu.registrationNumber}>
                              <td className="px-4 py-2 font-mono font-medium text-ink">
                                {stu.registrationNumber}
                              </td>
                              <td className="px-4 py-2 text-ink">{stu.studentName || '—'}</td>
                              <td className="px-4 py-2 text-muted">{stu.email}</td>
                              <td className="px-4 py-2 text-subtle">{stu.department || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Rejected / Skipped Table */}
                {preview.rejected.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-danger">
                      Rejected / Skipped Entries ({preview.rejected.length}
                      {preview.rejectedTruncated ? '+ shown' : ''})
                    </p>
                    <div className="max-h-56 overflow-y-auto rounded-lg border border-line">
                      <table className="min-w-full divide-y divide-line text-xs">
                        <thead className="sticky top-0 bg-canvas text-left font-medium text-subtle">
                          <tr>
                            <th className="px-4 py-2">Registration Number</th>
                            <th className="px-4 py-2">Category</th>
                            <th className="px-4 py-2">Reason</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line bg-surface">
                          {preview.rejected.map((item, idx) => (
                            <tr key={`${item.registrationNumber}-${idx}`}>
                              <td className="px-4 py-2 font-mono font-medium text-ink">
                                {item.registrationNumber}
                              </td>
                              <td className="px-4 py-2 text-danger">
                                {item.reason.replace(/_/g, ' ')}
                              </td>
                              <td className="px-4 py-2 text-muted">{item.message}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="btn-secondary"
                    disabled={runningJob}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmUpload()}
                    disabled={runningJob}
                    className="btn-primary"
                  >
                    {runningJob ? (
                      <>
                        <IconSpinner className="h-4 w-4" />
                        Processing…
                      </>
                    ) : (
                      <>
                        <IconCheck className="h-4 w-4" />
                        {preview.validCount === 0
                          ? 'Confirm & Submit (0 EXC)'
                          : `Confirm & Upload (${preview.validCount.toLocaleString()})`}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Attendance Updated Events & Full Semester Upload History */}
            {(updatedEventsList.length > 0 || semesterUploads.length > 0) && (
              <div className="card overflow-hidden">
                <div className="flex flex-col justify-between gap-3 border-b border-line px-6 py-4 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-sm font-semibold text-ink">
                      Attendance Updated Events ({selectedSemesterObj?.semesterName ?? selectedSemesterId})
                    </h2>
                    <p className="mt-0.5 text-xs text-subtle">
                      Showing all <strong>{updatedEventsList.length}</strong> updated event
                      {updatedEventsList.length === 1 ? '' : 's'} out of{' '}
                      <strong>{semesterEvents.length}</strong> total event
                      {semesterEvents.length === 1 ? '' : 's'} in this semester.
                    </p>
                  </div>

                  <div className="inline-flex rounded-lg border border-line bg-canvas p-1">
                    <button
                      type="button"
                      onClick={() => setHistoryTab('events')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        historyTab === 'events'
                          ? 'bg-surface text-ink shadow-card'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Updated Events ({updatedEventsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryTab('logs')}
                      className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                        historyTab === 'logs'
                          ? 'bg-surface text-ink shadow-card'
                          : 'text-muted hover:text-ink'
                      }`}
                    >
                      Upload Logs ({semesterUploads.length})
                    </button>
                  </div>
                </div>

                {historyTab === 'events' ? (
                  updatedEventsList.length === 0 ? (
                    <div className="px-6 py-8 text-center text-xs text-subtle">
                      No events have attendance updated in{' '}
                      {selectedSemesterObj?.semesterName ?? selectedSemesterId} yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-line text-xs">
                        <thead className="bg-canvas text-left font-medium text-subtle">
                          <tr>
                            <th className="px-5 py-3">S.No</th>
                            <th className="px-5 py-3">Event</th>
                            <th className="px-5 py-3">Event Date</th>
                            <th className="px-5 py-3 text-right">EXC Hours</th>
                            <th className="px-5 py-3 text-right">EXC Marked</th>
                            <th className="px-5 py-3">Last Updated</th>
                            <th className="px-5 py-3">Status</th>
                            <th className="px-5 py-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line bg-surface">
                          {updatedEventsList.map((row, idx) => (
                            <tr key={row.event.eventId} className="hover:bg-canvas/60">
                              <td className="px-5 py-3 font-mono text-subtle">{idx + 1}</td>
                              <td className="px-5 py-3 font-medium text-ink">
                                <p>{row.event.eventName}</p>
                                {row.uploadCount > 1 && (
                                  <p className="text-[11px] text-subtle">
                                    {row.uploadCount} uploads recorded
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-muted">
                                {formatEventDate(row.event.eventDate)}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-right font-mono text-ink">
                                {formatCreditHours(row.event.creditHours)} hrs
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-forest">
                                {(row.event.attendanceCount ?? 0).toLocaleString()}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-subtle">
                                {row.latestTimestamp ? formatDateTime(row.latestTimestamp) : '—'}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3">
                                {row.hasFailed ? (
                                  <span className="rounded-md border border-warning-border bg-warning-bg px-2 py-0.5 font-medium text-warning">
                                    partial / failed
                                  </span>
                                ) : (row.event.attendanceCount ?? 0) === 0 ? (
                                  <span className="rounded-md border border-line bg-canvas px-2 py-0.5 font-medium text-muted">
                                    0 EXC submitted
                                  </span>
                                ) : (
                                  <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                                    Updated
                                  </span>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-5 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedEventId(row.event.eventId);
                                    setMethod('marked');
                                    setPreview(null);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                  className="rounded-md border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-canvas"
                                >
                                  View / Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-line text-xs">
                      <thead className="bg-canvas text-left font-medium text-subtle">
                        <tr>
                          <th className="px-5 py-3">Event</th>
                          <th className="px-5 py-3">Timestamp</th>
                          <th className="px-5 py-3 text-right">Submitted</th>
                          <th className="px-5 py-3 text-right">EXC Recorded</th>
                          <th className="px-5 py-3 text-right">Batches</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line bg-surface">
                        {semesterUploads.map((job) => (
                          <tr key={job.uploadId} className="hover:bg-canvas/60">
                            <td className="px-5 py-3 font-medium text-ink">
                              {job.eventName || job.eventId}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3 text-subtle">
                              {formatDateTime(job.timestamp)}
                            </td>
                            <td className="px-5 py-3 text-right font-mono">
                              {job.totalSubmitted.toLocaleString()}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-semibold text-forest">
                              {job.totalAccepted.toLocaleString()}
                            </td>
                            <td className="px-5 py-3 text-right font-mono">
                              {job.completedBatches}/{job.totalBatches}
                            </td>
                            <td className="px-5 py-3">
                              <span className="rounded-md border border-line bg-canvas px-2 py-0.5 font-medium text-ink">
                                {job.uploadStatus.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right">
                              {(job.failedBatches?.length ?? 0) > 0 && (
                                <button
                                  type="button"
                                  disabled={retrying}
                                  onClick={() => void handleRetryFailedBatches(job.uploadId)}
                                  className="rounded border border-warning-border bg-warning-bg px-2 py-1 text-[11px] font-medium text-warning"
                                >
                                  Retry Failed
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </AdminLayout>
  );
}

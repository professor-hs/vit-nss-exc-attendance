import React, { useCallback, useEffect, useState } from 'react';
import Papa from 'papaparse';
import type {
  AuditLogEntry,
  RosterImportPreview,
  RosterImportResult,
  StudentRosterEntry,
} from '@shared/types';
import {
  isValidVitRegistrationNumber,
  isValidVitStudentEmail,
  normalizeEmail,
  normalizeRegistrationNumber,
} from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconSearch,
  IconSpinner,
  IconUpload,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { api } from '@/lib/api';
import { downloadTextFile, formatDateTime } from '@/lib/format';

interface ParsedRosterRow {
  registrationNumber: string;
  studentName?: string;
  email: string;
  department?: string;
  academicYear?: string;
}

export function ImportRosterPage() {
  const [roster, setRoster] = useState<StudentRosterEntry[]>([]);
  const [totalRosterCount, setTotalRosterCount] = useState(0);
  const [importHistory, setImportHistory] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [csvFileName, setCsvFileName] = useState('');
  const [parsedEntries, setParsedEntries] = useState<ParsedRosterRow[]>([]);
  const [allowOverwriteLinked, setAllowOverwriteLinked] = useState(false);

  const [preview, setPreview] = useState<RosterImportPreview | null>(null);
  const [importResult, setImportResult] = useState<RosterImportResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);

  // Single student form
  const [manualRegNo, setManualRegNo] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [manualDept, setManualDept] = useState('');
  const [manualYear, setManualYear] = useState('2026–27');
  const [savingSingle, setSavingSingle] = useState(false);

  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCursorStack([undefined]);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadRoster = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listRoster({
        search: debouncedSearch || undefined,
        pageSize,
        cursor: currentCursor,
      });
      setRoster(res.roster);
      setTotalRosterCount(res.totalCount);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
      setImportHistory(res.importHistory);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student roster.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, pageSize, currentCursor]);

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPreview(null);
    setImportResult(null);
    setError(null);

    if (!file) {
      setCsvFileName('');
      setParsedEntries([]);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError('Please upload a .csv file with columns: registration_number,email');
      return;
    }

    setCsvFileName(file.name);

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase().replace(/^\uFEFF/, ''),
      complete: (results) => {
        const fields = results.meta.fields ?? [];
        const regCol = fields.find(
          (f) => f === 'registration_number' || f === 'reg_no' || f === 'regno'
        );
        const emailCol = fields.find(
          (f) => f === 'email' || f === 'institutional_email' || f === 'vit_email'
        );
        const nameCol = fields.find(
          (f) => f === 'student_name' || f === 'name' || f === 'full_name'
        );
        const deptCol = fields.find((f) => f === 'department' || f === 'school');
        const yearCol = fields.find((f) => f === 'academic_year' || f === 'year');

        if (!regCol || !emailCol) {
          setError('CSV must contain both "registration_number" and "email" header columns.');
          setParsedEntries([]);
          return;
        }

        const entries: ParsedRosterRow[] = results.data
          .map((row) => ({
            registrationNumber: String(row[regCol] ?? '').trim(),
            studentName: nameCol ? String(row[nameCol] ?? '').trim() : '',
            email: String(row[emailCol] ?? '').trim(),
            department: deptCol ? String(row[deptCol] ?? '').trim() : '',
            academicYear: yearCol ? String(row[yearCol] ?? '').trim() : '',
          }))
          .filter((r) => r.registrationNumber || r.email);

        if (entries.length === 0) {
          setError('No student rows were found in the uploaded CSV.');
          setParsedEntries([]);
          return;
        }

        setParsedEntries(entries);
      },
      error: (err) => {
        setError(`CSV parse error: ${err.message}`);
        setParsedEntries([]);
      },
    });
  };

  const handlePreviewImport = async () => {
    if (parsedEntries.length === 0) {
      setError('Please upload a student roster CSV first.');
      return;
    }
    setPreviewing(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await api.previewRosterImport({
        entries: parsedEntries,
        allowOverwriteLinked,
      });
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Roster preview failed.');
    } finally {
      setPreviewing(false);
    }
  };

  const handleCommitImport = async () => {
    if (parsedEntries.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await api.commitRosterImport({
        entries: parsedEntries,
        allowOverwriteLinked,
      });
      setImportResult(res);
      setPreview(null);
      setParsedEntries([]);
      setCsvFileName('');
      setCursorStack([undefined]);
      await loadRoster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Roster import failed.');
    } finally {
      setImporting(false);
    }
  };

  const handleSingleStudentAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const regNo = normalizeRegistrationNumber(manualRegNo);
    const email = normalizeEmail(manualEmail);

    if (!isValidVitRegistrationNumber(regNo)) {
      setError('Invalid VIT Registration Number format (e.g., 23MID0283).');
      return;
    }
    if (!isValidVitStudentEmail(email)) {
      setError('Email must end with @vitstudent.ac.in.');
      return;
    }

    setSavingSingle(true);
    setError(null);
    setImportResult(null);

    try {
      const res = await api.commitRosterImport({
        entries: [
          {
            registrationNumber: regNo,
            studentName: manualName.trim(),
            email,
            department: manualDept.trim(),
            academicYear: manualYear.trim(),
          },
        ],
        allowOverwriteLinked: false,
      });

      if (res.rejectedCount > 0 && res.importedCount === 0) {
        setError(res.rejected[0]?.message || 'Could not add student to roster.');
      } else {
        setImportResult(res);
        setManualRegNo('');
        setManualName('');
        setManualEmail('');
        setManualDept('');
        await loadRoster();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student mapping.');
    } finally {
      setSavingSingle(false);
    }
  };

  const handleDownloadTemplate = () => {
    const template =
      '\uFEFFregistration_number,student_name,email,department,academic_year\r\n23MID0001,Sample Student,23mid0001@vitstudent.ac.in,SCOPE,2026–27\r\n23MID0002,Second Student,23mid0002@vitstudent.ac.in,SENSE,2026–27\r\n';
    downloadTextFile(template, 'nss-student-roster-template.csv');
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">
              Student Roster Import
            </h1>
            <p className="mt-1 text-sm text-subtle">
              Import official VIT student mappings (registration number, student name,{' '}
              <span className="font-mono">@vitstudent.ac.in</span> email, department, academic
              year).
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="btn-secondary text-xs"
          >
            <IconDownload className="h-3.5 w-3.5" />
            Download CSV Template
          </button>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {importResult && (
          <AlertBanner
            variant="success"
            title="Student Roster Updated"
            message={importResult.message}
            onDismiss={() => setImportResult(null)}
          />
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Bulk CSV Import */}
          <div className="card-padded space-y-4 lg:col-span-7">
            <h2 className="text-base font-semibold text-ink">Bulk CSV Import</h2>

            <label
              htmlFor="rosterCsvInput"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas px-6 py-8 text-center transition-colors hover:border-forest hover:bg-sage-soft"
            >
              <IconUpload className="h-6 w-6 text-forest" />
              <p className="mt-2.5 text-sm font-medium text-ink">
                {csvFileName || 'Select student roster CSV (up to 15,000 rows)'}
              </p>
              <p className="mt-1 text-xs text-subtle">
                Columns:{' '}
                <code className="font-mono text-ink">
                  registration_number, student_name, email, department, academic_year
                </code>
              </p>
              <input
                id="rosterCsvInput"
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {parsedEntries.length > 0 && (
              <p className="text-xs font-medium text-forest">
                Loaded {parsedEntries.length.toLocaleString()} rows from {csvFileName}.
              </p>
            )}

            <label className="flex items-start gap-2.5 rounded-lg border border-warning-border bg-warning-bg p-3 text-xs text-warning">
              <input
                type="checkbox"
                checked={allowOverwriteLinked}
                onChange={(e) => {
                  setAllowOverwriteLinked(e.target.checked);
                  setPreview(null);
                }}
                className="mt-0.5 h-4 w-4 rounded border-warning-border text-forest focus:ring-forest"
              />
              <span>
                <strong>Explicit Approval:</strong> Allow overwriting email mappings for already
                verified student accounts (unlinks old Google account if email changes).
              </span>
            </label>

            <button
              type="button"
              onClick={() => void handlePreviewImport()}
              disabled={previewing || importing || parsedEntries.length === 0}
              className="btn-primary"
            >
              {previewing ? (
                <>
                  <IconSpinner className="h-4 w-4" />
                  Validating Roster CSV…
                </>
              ) : (
                <span>Validate &amp; Preview Import</span>
              )}
            </button>
          </div>

          {/* Individual Mapping Form */}
          <div className="card-padded lg:col-span-5">
            <h2 className="text-base font-semibold text-ink">Add Individual Student</h2>
            <p className="mt-1 text-xs text-subtle">
              Register a single student mapping directly without uploading a full CSV.
            </p>

            <form onSubmit={handleSingleStudentAdd} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="singleReg" className="label-text text-xs">
                    Registration Number *
                  </label>
                  <input
                    id="singleReg"
                    type="text"
                    placeholder="23MID0001"
                    value={manualRegNo}
                    onChange={(e) => setManualRegNo(e.target.value.toUpperCase())}
                    className="input-field py-2 font-mono text-xs uppercase"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="singleName" className="label-text text-xs">
                    Student Name
                  </label>
                  <input
                    id="singleName"
                    type="text"
                    placeholder="Full Name"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="input-field py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="singleEmail" className="label-text text-xs">
                  Institutional VIT Email *
                </label>
                <input
                  id="singleEmail"
                  type="email"
                  placeholder="student.name2023@vitstudent.ac.in"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  className="input-field py-2 text-xs"
                  required
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="singleDept" className="label-text text-xs">
                    Department
                  </label>
                  <input
                    id="singleDept"
                    type="text"
                    placeholder="e.g., SCOPE"
                    value={manualDept}
                    onChange={(e) => setManualDept(e.target.value)}
                    className="input-field py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="singleYear" className="label-text text-xs">
                    Academic Year
                  </label>
                  <input
                    id="singleYear"
                    type="text"
                    placeholder="2026–27"
                    value={manualYear}
                    onChange={(e) => setManualYear(e.target.value)}
                    className="input-field py-2 text-xs"
                  />
                </div>
              </div>

              <button type="submit" disabled={savingSingle} className="btn-primary w-full text-xs">
                {savingSingle ? 'Saving…' : 'Add to Authorized Roster'}
              </button>
            </form>
          </div>
        </div>

        {/* Preview Panel */}
        {preview && (
          <div className="card-padded space-y-4">
            <h2 className="text-base font-semibold text-ink">Roster Import Preview</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: 'Submitted', val: preview.totalSubmitted, tone: 'text-ink' },
                { label: 'New Students', val: preview.newCount, tone: 'text-forest' },
                { label: 'Updates', val: preview.updateCount, tone: 'text-ink' },
                { label: 'Protected Linked', val: preview.protectedLinkedCount, tone: 'text-warning' },
                { label: 'Rejected', val: preview.rejectedCount, tone: 'text-danger' },
              ].map((s) => (
                <div key={s.label} className="rounded-lg border border-line bg-canvas p-3">
                  <p className="text-[11px] text-subtle">{s.label}</p>
                  <p className={`mt-1 text-xl font-semibold ${s.tone}`}>
                    {s.val.toLocaleString()}
                  </p>
                </div>
              ))}
            </div>

            {preview.rejected.length > 0 && (
              <div className="max-h-56 overflow-y-auto rounded-lg border border-line">
                <table className="min-w-full divide-y divide-line text-xs">
                  <thead className="bg-canvas text-left font-medium text-subtle">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Reg No</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {preview.rejected.map((r, i) => (
                      <tr key={`${r.rowNumber}-${i}`}>
                        <td className="px-3 py-2 text-subtle">#{r.rowNumber}</td>
                        <td className="px-3 py-2 font-mono font-medium">{r.registrationNumber}</td>
                        <td className="px-3 py-2 text-muted">{r.email}</td>
                        <td className="px-3 py-2 text-danger">{r.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end gap-3 border-t border-line pt-4">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="btn-secondary"
                disabled={importing}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCommitImport()}
                disabled={importing || preview.validCount === 0}
                className="btn-primary"
              >
                {importing ? (
                  <>
                    <IconSpinner className="h-4 w-4" />
                    Importing…
                  </>
                ) : (
                  <>
                    <IconCheck className="h-4 w-4" />
                    Confirm &amp; Import ({preview.validCount.toLocaleString()})
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Roster Directory & Import History */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="card overflow-hidden lg:col-span-8">
            <div className="flex flex-col justify-between gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Authorized Roster ({totalRosterCount.toLocaleString()})
                </h2>
                <p className="text-xs text-subtle">Server-paginated student directory.</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative sm:w-52">
                  <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                  <input
                    type="search"
                    placeholder="Prefix search…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="input-field py-1.5 pl-8 text-xs"
                  />
                </div>
                <select
                  aria-label="Roster page size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value) as 25 | 50);
                    setCursorStack([undefined]);
                  }}
                  className="input-field w-auto py-1.5 text-xs"
                >
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            {loading ? (
              <LoadingScreen fullPage={false} message="Loading student roster…" />
            ) : roster.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No students in roster"
                  description="Upload a CSV or add students individually to populate the authorized roster."
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-xs">
                    <thead className="bg-canvas text-left font-medium text-subtle">
                      <tr>
                        <th className="px-4 py-2.5">Reg No</th>
                        <th className="px-4 py-2.5">Name &amp; Department</th>
                        <th className="px-4 py-2.5">VIT Email</th>
                        <th className="px-4 py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {roster.map((entry) => (
                        <tr key={entry.registrationNumber} className="hover:bg-canvas/60">
                          <td className="px-4 py-2.5 font-mono font-semibold text-ink">
                            {entry.registrationNumber}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-ink">{entry.studentName || '—'}</p>
                            {entry.department && (
                              <p className="text-[11px] text-subtle">{entry.department}</p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-muted">{entry.email}</td>
                          <td className="px-4 py-2.5">
                            {entry.linkedUid ? (
                              <span className="rounded-md bg-sage px-2 py-0.5 font-medium text-forest-dark">
                                Linked
                              </span>
                            ) : (
                              <span className="rounded-md bg-canvas px-2 py-0.5 font-medium text-subtle">
                                Pending
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-muted">
                  <span>
                    Page <strong className="text-ink">{currentPage}</strong> ·{' '}
                    {totalRosterCount.toLocaleString()} total
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={currentPage <= 1}
                      onClick={() =>
                        setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                      }
                      className="btn-secondary px-2 py-1 text-xs"
                    >
                      <IconChevronLeft className="h-3.5 w-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={!hasMore || !nextCursor}
                      onClick={() => {
                        if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
                      }}
                      className="btn-secondary px-2 py-1 text-xs"
                    >
                      Next
                      <IconChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="card overflow-hidden lg:col-span-4">
            <div className="border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold text-ink">Import History</h2>
            </div>
            {importHistory.length === 0 ? (
              <p className="p-5 text-xs text-subtle">No roster imports recorded yet.</p>
            ) : (
              <div className="max-h-96 divide-y divide-line overflow-y-auto">
                {importHistory.map((log) => (
                  <div key={log.logId} className="px-5 py-3 text-xs">
                    <p className="font-medium text-ink">{log.description}</p>
                    <p className="mt-1 text-[11px] text-subtle">
                      {formatDateTime(log.timestamp)} · {log.performedByEmail || log.performedBy}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

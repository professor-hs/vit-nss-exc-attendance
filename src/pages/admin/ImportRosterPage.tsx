import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  AuditLogEntry,
  FacultyRecord,
  RosterImportPreview,
  RosterImportResult,
  SemesterRecord,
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
  IconArrowRight,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconPlus,
  IconSearch,
  IconSpinner,
  IconUpload,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { Modal } from '@/components/common/Modal';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { api } from '@/lib/api';
import { downloadExcelTemplate, parseExcelFile } from '@/lib/excel';
import { formatDateTime } from '@/lib/format';

interface ParsedRosterRow {
  registrationNumber: string;
  studentName?: string;
  programme?: string;
  email?: string;
  facultyName?: string;
  department?: string; // School
  academicYear?: string;
}

export function ImportRosterPage() {
  // Step 1: Semester Selection State (always opens on Semester List first)
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [activeSemesterId, setActiveSemesterId] = useState<string>('fall_2026_27');
  const [loadingSemesters, setLoadingSemesters] = useState(true);
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(null);

  // Step 2: Semester-scoped Faculties & Roster State
  const [faculties, setFaculties] = useState<FacultyRecord[]>([]);
  const [roster, setRoster] = useState<StudentRosterEntry[]>([]);
  const [totalRosterCount, setTotalRosterCount] = useState(0);
  const [importHistory, setImportHistory] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Directory filters & pagination
  const [directoryFacultyId, setDirectoryFacultyId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // Bulk Excel upload state
  const [uploadFacultyId, setUploadFacultyId] = useState<string>('');
  const [excelFileName, setExcelFileName] = useState('');
  const [parsedEntries, setParsedEntries] = useState<ParsedRosterRow[]>([]);
  const [allowOverwriteLinked, setAllowOverwriteLinked] = useState(false);

  const [preview, setPreview] = useState<RosterImportPreview | null>(null);
  const [importResult, setImportResult] = useState<RosterImportResult | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const [importing, setImporting] = useState(false);

  // Single student add form
  const [manualProgramme, setManualProgramme] = useState('');
  const [manualRegNo, setManualRegNo] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualDept, setManualDept] = useState(''); // School
  const [manualEmail, setManualEmail] = useState('');
  const [manualFacultyId, setManualFacultyId] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);

  // Edit / Create Faculty modal state
  const [editingFaculty, setEditingFaculty] = useState<FacultyRecord | null>(null);
  const [isAddingFaculty, setIsAddingFaculty] = useState(false);
  const [facNameInput, setFacNameInput] = useState('');
  const [facPositionInput, setFacPositionInput] = useState('');
  const [facDeptInput, setFacDeptInput] = useState('');
  const [facEmailInput, setFacEmailInput] = useState('');
  const [savingFaculty, setSavingFaculty] = useState(false);

  // Remove students (single or multi-select) state
  const [selectedRegNos, setSelectedRegNos] = useState<Set<string>>(new Set());
  const [pendingRemovalRegNos, setPendingRemovalRegNos] = useState<string[]>([]);
  const [removeAttendanceToo, setRemoveAttendanceToo] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Inline faculty reassignment state
  const [reassigningRegNo, setReassigningRegNo] = useState<string | null>(null);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;

  const selectedSemester = semesters.find((s) => s.semesterId === selectedSemesterId) ?? null;

  const loadSemesters = useCallback(async () => {
    setLoadingSemesters(true);
    setError(null);
    try {
      const res = await api.listSemesters();
      setSemesters(res.semesters ?? []);
      setActiveSemesterId(res.activeSemesterId || 'fall_2026_27');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load semesters.');
    } finally {
      setLoadingSemesters(false);
    }
  }, []);

  useEffect(() => {
    void loadSemesters();
  }, [loadSemesters]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCursorStack([undefined]);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const handleOpenSemester = (semId: string) => {
    setSelectedSemesterId(semId);
    setDirectoryFacultyId('all');
    setSearch('');
    setDebouncedSearch('');
    setCursorStack([undefined]);
    setPreview(null);
    setImportResult(null);
    setStatusMessage(null);
    setError(null);
    setParsedEntries([]);
    setExcelFileName('');
    setSelectedRegNos(new Set());
    setUploadFacultyId('');
    setManualFacultyId('');
  };

  const loadRoster = useCallback(async () => {
    if (!selectedSemesterId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listRoster({
        semesterId: selectedSemesterId,
        search: debouncedSearch || undefined,
        facultyId: directoryFacultyId !== 'all' ? directoryFacultyId : undefined,
        pageSize,
        cursor: currentCursor,
      });
      setRoster(res.roster);
      setFaculties(res.faculties ?? []);
      setTotalRosterCount(res.totalCount);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
      setImportHistory(res.importHistory);
      setSelectedRegNos(new Set());

      if (res.faculties?.length) {
        setUploadFacultyId((prev) =>
          res.faculties.some((f) => f.facultyId === prev) ? prev : res.faculties[0].facultyId
        );
        setManualFacultyId((prev) =>
          res.faculties.some((f) => f.facultyId === prev) ? prev : res.faculties[0].facultyId
        );
      } else {
        setUploadFacultyId('');
        setManualFacultyId('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student roster.');
    } finally {
      setLoading(false);
    }
  }, [selectedSemesterId, debouncedSearch, directoryFacultyId, pageSize, currentCursor]);

  useEffect(() => {
    if (selectedSemesterId) {
      void loadRoster();
    }
  }, [selectedSemesterId, loadRoster]);

  const getDisplayPosition = (fac: FacultyRecord): string => {
    if (fac.position?.trim()) return fac.position.trim();
    const legacy = fac.unitName?.trim() || '';
    if (legacy && !/^(nss\s+)?(unit|faculty)\s*[-]?\s*\d+$/i.test(legacy)) {
      return legacy;
    }
    return '';
  };

  const openEditFacultyModal = (fac: FacultyRecord) => {
    setIsAddingFaculty(false);
    setEditingFaculty(fac);
    setFacNameInput(fac.facultyName);
    setFacPositionInput(getDisplayPosition(fac));
    setFacDeptInput(fac.department || '');
    setFacEmailInput(fac.email || '');
  };

  const openAddFacultyModal = () => {
    setEditingFaculty(null);
    setIsAddingFaculty(true);
    setFacNameInput('');
    setFacPositionInput('');
    setFacDeptInput('');
    setFacEmailInput('');
  };

  const handleSaveFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facNameInput.trim() || !selectedSemesterId) return;
    setSavingFaculty(true);
    setError(null);
    try {
      const res = await api.saveFaculty({
        semesterId: selectedSemesterId,
        facultyId: editingFaculty?.facultyId,
        slotNumber: editingFaculty?.slotNumber ?? faculties.length + 1,
        facultyName: facNameInput.trim(),
        position: facPositionInput.trim(),
        department: facDeptInput.trim(),
        email: facEmailInput.trim(),
      });
      setFaculties(res.faculties);
      setStatusMessage(res.message);
      setEditingFaculty(null);
      setIsAddingFaculty(false);
      await Promise.all([loadRoster(), loadSemesters()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save faculty details.');
    } finally {
      setSavingFaculty(false);
    }
  };

  const handleSelectFacultyDataset = (facultyId: string) => {
    setUploadFacultyId(facultyId);
    setManualFacultyId(facultyId);
    setDirectoryFacultyId(facultyId);
    setCursorStack([undefined]);
    setPreview(null);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setPreview(null);
    setImportResult(null);
    setError(null);

    if (!file) {
      setExcelFileName('');
      setParsedEntries([]);
      return;
    }

    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      setError(
        'Please upload an Excel workbook (.xlsx or .xls) with columns: Programme, Register No, Name, School.'
      );
      return;
    }

    setExcelFileName(file.name);

    try {
      const { headers, rows } = await parseExcelFile(file);
      const regCol = headers.find(
        (h) =>
          h === 'register no' ||
          h === 'register number' ||
          h === 'registration number' ||
          h === 'registration no' ||
          h === 'reg no' ||
          h === 'regno' ||
          h.includes('register')
      );
      const progCol = headers.find((h) => h === 'programme' || h === 'program' || h === 'course');
      const nameCol = headers.find(
        (h) => h === 'name' || h === 'student name' || h === 'full name'
      );
      const schoolCol = headers.find(
        (h) => h === 'school' || h === 'department' || h === 'dept'
      );
      const emailCol = headers.find(
        (h) => h === 'email' || h === 'institutional email' || h === 'vit email'
      );
      const facCol = headers.find(
        (h) =>
          h === 'faculty name' || h === 'faculty' || h === 'nss faculty' || h === 'faculty id'
      );

      if (!regCol) {
        setError(
          'Excel file must include a "Register No" column (expected columns: Programme, Register No, Name, School).'
        );
        setParsedEntries([]);
        return;
      }

      const entries: ParsedRosterRow[] = rows
        .map((row) => ({
          programme: progCol ? String(row[progCol] ?? '').trim() : '',
          registrationNumber: String(row[regCol] ?? '').trim(),
          studentName: nameCol ? String(row[nameCol] ?? '').trim() : '',
          department: schoolCol ? String(row[schoolCol] ?? '').trim() : '',
          email: emailCol ? String(row[emailCol] ?? '').trim() : '',
          facultyName: facCol ? String(row[facCol] ?? '').trim() : '',
        }))
        .filter((r) => r.registrationNumber);

      if (entries.length === 0) {
        setError('No student rows were found in the uploaded Excel file.');
        setParsedEntries([]);
        return;
      }

      setParsedEntries(entries);
    } catch (err) {
      setError(
        `Failed to read Excel file: ${err instanceof Error ? err.message : 'Invalid workbook'}`
      );
      setParsedEntries([]);
    }
  };

  const handlePreviewImport = async () => {
    if (!selectedSemesterId) return;
    if (parsedEntries.length === 0) {
      setError('Please upload a student roster Excel (.xlsx) file first.');
      return;
    }
    setPreviewing(true);
    setError(null);
    setImportResult(null);
    try {
      const res = await api.previewRosterImport({
        semesterId: selectedSemesterId,
        facultyId: uploadFacultyId || undefined,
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
    if (!selectedSemesterId || parsedEntries.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await api.commitRosterImport({
        semesterId: selectedSemesterId,
        facultyId: uploadFacultyId || undefined,
        entries: parsedEntries,
        allowOverwriteLinked,
      });
      setImportResult(res);
      setPreview(null);
      setParsedEntries([]);
      setExcelFileName('');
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
    if (!selectedSemesterId) return;
    const regNo = normalizeRegistrationNumber(manualRegNo);
    const email = normalizeEmail(manualEmail);

    if (!isValidVitRegistrationNumber(regNo)) {
      setError('Invalid Register No format (e.g., 23MID0283).');
      return;
    }
    if (email && !isValidVitStudentEmail(email)) {
      setError('If entered, email must be a valid institutional email address.');
      return;
    }

    setSavingSingle(true);
    setError(null);
    setImportResult(null);
    setStatusMessage(null);

    try {
      const res = await api.commitRosterImport({
        semesterId: selectedSemesterId,
        facultyId: manualFacultyId || undefined,
        entries: [
          {
            programme: manualProgramme.trim(),
            registrationNumber: regNo,
            studentName: manualName.trim(),
            department: manualDept.trim(),
            email: email || undefined,
          },
        ],
        allowOverwriteLinked: false,
      });

      if (res.rejectedCount > 0 && res.importedCount === 0) {
        setError(res.rejected[0]?.message || 'Could not add student to roster.');
      } else {
        setImportResult(res);
        setManualProgramme('');
        setManualRegNo('');
        setManualName('');
        setManualDept('');
        setManualEmail('');
        await loadRoster();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save student record.');
    } finally {
      setSavingSingle(false);
    }
  };

  const handleReassignFaculty = async (registrationNumber: string, newFacultyId: string) => {
    if (!selectedSemesterId) return;
    setReassigningRegNo(registrationNumber);
    setError(null);
    try {
      const res = await api.updateStudentFaculty(
        registrationNumber,
        newFacultyId,
        selectedSemesterId
      );
      setStatusMessage(res.message);
      await loadRoster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update faculty assignment.');
    } finally {
      setReassigningRegNo(null);
    }
  };

  const handleConfirmRemoval = async () => {
    if (!selectedSemesterId || pendingRemovalRegNos.length === 0) return;
    setRemoving(true);
    setError(null);
    try {
      const res = await api.removeStudents({
        semesterId: selectedSemesterId,
        registrationNumbers: pendingRemovalRegNos,
        removeAttendance: removeAttendanceToo,
      });
      setStatusMessage(res.message);
      setPendingRemovalRegNos([]);
      setRemoveAttendanceToo(false);
      setSelectedRegNos(new Set());
      setCursorStack([undefined]);
      await loadRoster();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student(s).');
    } finally {
      setRemoving(false);
    }
  };

  const toggleSelectRow = (regNo: string) => {
    setSelectedRegNos((prev) => {
      const next = new Set(prev);
      if (next.has(regNo)) next.delete(regNo);
      else next.add(regNo);
      return next;
    });
  };

  const toggleSelectAllOnPage = () => {
    if (roster.length === 0) return;
    const allSelected = roster.every((r) => selectedRegNos.has(r.registrationNumber));
    if (allSelected) {
      setSelectedRegNos(new Set());
    } else {
      setSelectedRegNos(new Set(roster.map((r) => r.registrationNumber)));
    }
  };

  const handleDownloadTemplate = () => {
    downloadExcelTemplate({
      sheetName: 'Students',
      headers: ['Programme', 'Register No', 'Name', 'School'],
      rows: [
        ['B.Tech - Computer Science and Engineering', '23BCE0001', 'Sample Student One', 'SCOPE'],
        ['M.Tech Integrated - Data Science', '23MID0283', 'Sample Student Two', 'SCOPE'],
      ],
      filename: 'nss-faculty-student-list-template.xlsx',
    });
  };

  const selectedUploadFaculty = faculties.find((f) => f.facultyId === uploadFacultyId);
  const totalStudentsAcrossFaculties = faculties.reduce(
    (sum, f) => sum + (f.studentCount ?? 0),
    0
  );

  // =========================================================================
  // VIEW 1: Semester List (always displayed first on entering Faculties & Roster)
  // =========================================================================
  if (!selectedSemesterId) {
    return (
      <AdminLayout>
        <div className="space-y-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Faculties &amp; Student Roster
              </h1>
              <p className="mt-1 text-sm text-subtle">
                Select a semester below to view and manage its NSS faculties and student roster.
              </p>
            </div>
            <Link to="/admin/semesters" className="btn-secondary text-xs">
              <IconPlus className="h-3.5 w-3.5" />
              Create / Manage Semesters
            </Link>
          </div>

          {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

          {loadingSemesters ? (
            <div className="card">
              <LoadingScreen fullPage={false} message="Loading semesters…" />
            </div>
          ) : semesters.length === 0 ? (
            <div className="card p-6">
              <EmptyState
                title="No semesters found"
                description="Create an academic semester first to configure its faculties and student roster."
                action={
                  <Link to="/admin/semesters" className="btn-primary text-xs">
                    Go to Semesters
                  </Link>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {semesters.map((sem) => {
                const isActive = sem.semesterId === activeSemesterId;
                return (
                  <div
                    key={sem.semesterId}
                    className={`card flex flex-col justify-between p-5 transition-all hover:border-forest/50 ${
                      isActive ? 'ring-1 ring-forest/20' : ''
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-subtle">
                            Academic Year {sem.academicYear}
                          </p>
                          <h2 className="mt-0.5 text-lg font-semibold tracking-tight text-ink">
                            {sem.semesterName}
                          </h2>
                        </div>
                        {isActive ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-medium text-forest-dark">
                            <IconCheck className="h-3 w-3 text-forest" />
                            Active
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-md border border-line bg-canvas px-2 py-0.5 text-xs font-medium text-muted">
                            {sem.status}
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs text-muted">
                        {sem.startDate} → {sem.endDate}
                      </p>

                      <div className="mt-4 grid grid-cols-2 gap-2.5">
                        <div className="rounded-lg border border-line bg-canvas px-3 py-2.5">
                          <p className="text-[11px] text-subtle">NSS Faculties</p>
                          <p className="mt-0.5 text-lg font-semibold text-forest-dark">
                            {sem.facultyCount ?? 8}
                          </p>
                        </div>
                        <div className="rounded-lg border border-line bg-canvas px-3 py-2.5">
                          <p className="text-[11px] text-subtle">Published Events</p>
                          <p className="mt-0.5 text-lg font-semibold text-ink">
                            {sem.eligibleEventCount ?? 0}
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenSemester(sem.semesterId)}
                      className="btn-primary mt-5 w-full justify-between text-xs"
                    >
                      <span>Open Faculties &amp; Roster</span>
                      <IconArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </AdminLayout>
    );
  }

  // =========================================================================
  // VIEW 2: Selected Semester Faculties & Student Roster Workspace
  // =========================================================================
  const semesterTitle = selectedSemester?.semesterName ?? selectedSemesterId;

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Top Semester Navigation Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedSemesterId(null)}
            className="btn-secondary px-3 py-1.5 text-xs"
          >
            <IconChevronLeft className="h-3.5 w-3.5" />
            All Semesters
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="switchRosterSemester" className="text-xs text-subtle">
              Semester:
            </label>
            <select
              id="switchRosterSemester"
              value={selectedSemesterId}
              onChange={(e) => handleOpenSemester(e.target.value)}
              className="input-field w-auto py-1.5 text-xs font-medium"
            >
              {semesters.map((sem) => (
                <option key={sem.semesterId} value={sem.semesterId}>
                  {sem.semesterName} {sem.semesterId === activeSemesterId ? '(Active)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Faculties &amp; Student Roster
              </h1>
              <span className="rounded-md border border-sage-border bg-sage px-2.5 py-0.5 text-xs font-semibold text-forest-dark">
                {semesterTitle}
              </span>
            </div>
            <p className="mt-1 text-sm text-subtle">
              Manage NSS faculties for {semesterTitle}, upload each faculty&apos;s student Excel
              workbook, and add or remove individual students. Assigned faculty names automatically
              appear on each student&apos;s attendance dashboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddFacultyModal}
              className="btn-secondary text-xs"
            >
              <IconPlus className="h-3.5 w-3.5" />
              Add Faculty
            </button>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="btn-secondary text-xs"
            >
              <IconDownload className="h-3.5 w-3.5" />
              Download Excel Template (.xlsx)
            </button>
          </div>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {statusMessage && (
          <AlertBanner
            variant="success"
            message={statusMessage}
            onDismiss={() => setStatusMessage(null)}
          />
        )}
        {importResult && (
          <AlertBanner
            variant="success"
            title="Student Roster Updated"
            message={importResult.message}
            onDismiss={() => setImportResult(null)}
          />
        )}

        {/* Section 1: Semester-Wise NSS Faculties Cards */}
        <section className="space-y-3" aria-label="NSS Faculties">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-ink">NSS Faculties</h2>
              <p className="text-xs text-subtle">
                Edit each faculty&apos;s name and select any faculty to upload or inspect its
                student list ({totalStudentsAcrossFaculties.toLocaleString()} assigned across{' '}
                {faculties.length} {faculties.length === 1 ? 'faculty' : 'faculties'}).
              </p>
            </div>
            {directoryFacultyId !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setDirectoryFacultyId('all');
                  setCursorStack([undefined]);
                }}
                className="btn-secondary px-3 py-1.5 text-xs"
              >
                Show All Faculties
              </button>
            )}
          </div>

          {loading && faculties.length === 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="card h-28 animate-pulse bg-surface p-4" />
              ))}
            </div>
          ) : faculties.length === 0 ? (
            <div className="card p-6">
              <EmptyState
                title="No faculties configured for this semester yet"
                description="Add a faculty below or update the faculty count in Semester Management."
                action={
                  <button
                    type="button"
                    onClick={openAddFacultyModal}
                    className="btn-primary text-xs"
                  >
                    <IconPlus className="h-3.5 w-3.5" />
                    Add Faculty
                  </button>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {faculties.map((fac) => {
                const isFocused = directoryFacultyId === fac.facultyId;
                const displayPosition = getDisplayPosition(fac);
                return (
                  <div
                    key={fac.facultyId}
                    className={`flex flex-col justify-between rounded-xl border bg-surface p-4 transition-all ${
                      isFocused
                        ? 'border-forest ring-1 ring-forest/30'
                        : 'border-line hover:border-forest/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3
                          className="text-sm font-bold leading-snug text-ink"
                          title={fac.facultyName}
                        >
                          {fac.facultyName}
                        </h3>
                        {displayPosition && (
                          <p
                            className="mt-0.5 truncate text-xs font-medium text-forest"
                            title={displayPosition}
                          >
                            {displayPosition}
                          </p>
                        )}
                        {fac.department && (
                          <p
                            className="mt-0.5 truncate text-xs text-subtle"
                            title={fac.department}
                          >
                            {fac.department}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-semibold text-forest-dark">
                        {(fac.studentCount ?? 0).toLocaleString()}
                      </span>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2 border-t border-line pt-3">
                      <button
                        type="button"
                        onClick={() => handleSelectFacultyDataset(fac.facultyId)}
                        className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          isFocused
                            ? 'bg-forest text-white'
                            : 'border border-line bg-canvas text-ink hover:bg-sage hover:text-forest-dark'
                        }`}
                      >
                        {isFocused ? 'Selected' : 'Manage List'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditFacultyModal(fac)}
                        className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-muted hover:bg-canvas hover:text-ink"
                      >
                        Edit
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Bulk Excel Upload + Add Individual Student */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Bulk Excel Import */}
          <div className="card-padded space-y-4 lg:col-span-7">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-base font-semibold text-ink">
                  Upload Faculty Student List (Excel .xlsx)
                </h2>
                <p className="mt-0.5 text-xs text-subtle">
                  Upload each faculty&apos;s Excel workbook for {semesterTitle} containing{' '}
                  <code className="font-mono text-ink">Programme, Register No, Name, School</code>.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="uploadFacultySelect" className="label-text text-xs">
                Assign Uploaded Students To NSS Faculty
              </label>
              <select
                id="uploadFacultySelect"
                value={uploadFacultyId}
                onChange={(e) => {
                  setUploadFacultyId(e.target.value);
                  setPreview(null);
                }}
                className="input-field py-2 text-xs font-medium"
              >
                {faculties.map((fac) => (
                  <option key={fac.facultyId} value={fac.facultyId}>
                    {fac.facultyName}
                    {fac.department ? ` · ${fac.department}` : ''} (
                    {(fac.studentCount ?? 0).toLocaleString()} students)
                  </option>
                ))}
              </select>
            </div>

            <label
              htmlFor="rosterExcelInput"
              className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas px-6 py-7 text-center transition-colors hover:border-forest hover:bg-sage-soft"
            >
              <IconUpload className="h-6 w-6 text-forest" />
              <p className="mt-2.5 text-sm font-medium text-ink">
                {excelFileName ||
                  (selectedUploadFaculty
                    ? `Select Excel (.xlsx) student list for ${selectedUploadFaculty.facultyName}`
                    : 'Select student roster Excel workbook (.xlsx / .xls)')}
              </p>
              <p className="mt-1 text-xs text-subtle">
                Excel columns:{' '}
                <code className="font-mono text-ink">
                  Programme, Register No, Name, School
                </code>
              </p>
              <input
                id="rosterExcelInput"
                type="file"
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>

            {parsedEntries.length > 0 && (
              <p className="text-xs font-medium text-forest">
                Loaded {parsedEntries.length.toLocaleString()} rows from {excelFileName}
                {selectedUploadFaculty ? ` → ${selectedUploadFaculty.facultyName}` : ''}.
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
                  Validating Excel Workbook…
                </>
              ) : (
                <span>Validate &amp; Preview Import</span>
              )}
            </button>
          </div>

          {/* Individual Student Add Form */}
          <div className="card-padded lg:col-span-5">
            <h2 className="text-base font-semibold text-ink">Add Individual Student</h2>
            <p className="mt-1 text-xs text-subtle">
              Add a student directly to {semesterTitle} and assign their NSS faculty.
            </p>

            <form onSubmit={handleSingleStudentAdd} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="singleReg" className="label-text text-xs">
                    Register No *
                  </label>
                  <input
                    id="singleReg"
                    type="text"
                    placeholder="23MID0283"
                    value={manualRegNo}
                    onChange={(e) => setManualRegNo(e.target.value.toUpperCase())}
                    className="input-field py-2 font-mono text-xs uppercase"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="singleName" className="label-text text-xs">
                    Name *
                  </label>
                  <input
                    id="singleName"
                    type="text"
                    placeholder="Student Full Name"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="input-field py-2 text-xs"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="singleProg" className="label-text text-xs">
                    Programme
                  </label>
                  <input
                    id="singleProg"
                    type="text"
                    placeholder="e.g., B.Tech - CSE"
                    value={manualProgramme}
                    onChange={(e) => setManualProgramme(e.target.value)}
                    className="input-field py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="singleDept" className="label-text text-xs">
                    School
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
              </div>

              <div>
                <label htmlFor="singleFaculty" className="label-text text-xs">
                  Assigned NSS Faculty *
                </label>
                <select
                  id="singleFaculty"
                  value={manualFacultyId}
                  onChange={(e) => setManualFacultyId(e.target.value)}
                  className="input-field py-2 text-xs font-medium"
                  required
                >
                  {faculties.map((fac) => (
                    <option key={fac.facultyId} value={fac.facultyId}>
                      {fac.facultyName}
                      {fac.department ? ` · ${fac.department}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="singleEmail" className="label-text text-xs">
                  Institutional Email (Optional — auto-linked on first sign-in)
                </label>
                <input
                  id="singleEmail"
                  type="email"
                  placeholder="student.name@institution.edu"
                  value={manualEmail}
                  onChange={(e) => setManualEmail(e.target.value)}
                  className="input-field py-2 text-xs"
                />
              </div>

              <button type="submit" disabled={savingSingle} className="btn-primary w-full text-xs">
                {savingSingle ? 'Saving…' : 'Add Student to Roster'}
              </button>
            </form>
          </div>
        </div>

        {/* Preview Panel */}
        {preview && (
          <div className="card-padded space-y-4">
            <h2 className="text-base font-semibold text-ink">
              Roster Import Preview ({semesterTitle})
              {selectedUploadFaculty ? ` · ${selectedUploadFaculty.facultyName}` : ''}
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: 'Submitted', val: preview.totalSubmitted, tone: 'text-ink' },
                { label: 'New Students', val: preview.newCount, tone: 'text-forest' },
                { label: 'Updates', val: preview.updateCount, tone: 'text-ink' },
                {
                  label: 'Protected Linked',
                  val: preview.protectedLinkedCount,
                  tone: 'text-warning',
                },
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

        {/* Section 3: Authorized Student Roster Directory & Import History */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="card overflow-hidden lg:col-span-8">
            <div className="flex flex-col justify-between gap-3 border-b border-line px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Authorized Roster ({totalRosterCount.toLocaleString()})
                  </h2>
                  <p className="text-xs text-subtle">
                    Showing students enrolled in {semesterTitle}. Filter by faculty, reassign
                    faculty, or remove students.
                  </p>
                </div>
                {selectedRegNos.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setPendingRemovalRegNos(Array.from(selectedRegNos))}
                    className="rounded-lg border border-danger-border bg-danger-bg px-3 py-1.5 text-xs font-medium text-danger hover:opacity-90"
                  >
                    Remove Selected ({selectedRegNos.size})
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter roster by faculty"
                  value={directoryFacultyId}
                  onChange={(e) => {
                    setDirectoryFacultyId(e.target.value);
                    setCursorStack([undefined]);
                  }}
                  className="input-field w-auto py-1.5 text-xs font-medium"
                >
                  <option value="all">All Faculties</option>
                  {faculties.map((fac) => (
                    <option key={fac.facultyId} value={fac.facultyId}>
                      {fac.facultyName} ({fac.studentCount ?? 0})
                    </option>
                  ))}
                </select>

                <div className="relative flex-1 sm:max-w-[210px]">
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
                  title="No students in this view"
                  description={
                    directoryFacultyId !== 'all'
                      ? 'Upload an Excel (.xlsx) student list for this faculty or add students individually above.'
                      : `Upload an Excel (.xlsx) file or add students individually to populate the ${semesterTitle} roster.`
                  }
                />
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-line text-xs">
                    <thead className="bg-canvas text-left font-medium text-subtle">
                      <tr>
                        <th className="w-8 px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label="Select all students on page"
                            checked={
                              roster.length > 0 &&
                              roster.every((r) => selectedRegNos.has(r.registrationNumber))
                            }
                            onChange={toggleSelectAllOnPage}
                            className="h-3.5 w-3.5 rounded border-line text-forest focus:ring-forest"
                          />
                        </th>
                        <th className="px-3 py-2.5">Register No</th>
                        <th className="px-3 py-2.5">Name, Programme &amp; School</th>
                        <th className="px-3 py-2.5">NSS Faculty</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line bg-surface">
                      {roster.map((entry) => (
                        <tr key={entry.registrationNumber} className="hover:bg-canvas/60">
                          <td className="px-3 py-2.5">
                            <input
                              type="checkbox"
                              aria-label={`Select ${entry.registrationNumber}`}
                              checked={selectedRegNos.has(entry.registrationNumber)}
                              onChange={() => toggleSelectRow(entry.registrationNumber)}
                              className="h-3.5 w-3.5 rounded border-line text-forest focus:ring-forest"
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 font-mono font-semibold text-ink">
                            {entry.registrationNumber}
                          </td>
                          <td className="px-3 py-2.5">
                            <p className="font-medium text-ink">{entry.studentName || '—'}</p>
                            <p className="text-[11px] text-muted">
                              {[entry.programme, entry.department].filter(Boolean).join(' · ') ||
                                entry.email ||
                                '—'}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <select
                              aria-label={`Assign faculty for ${entry.registrationNumber}`}
                              value={entry.facultyId || ''}
                              disabled={reassigningRegNo === entry.registrationNumber}
                              onChange={(e) =>
                                void handleReassignFaculty(
                                  entry.registrationNumber,
                                  e.target.value
                                )
                              }
                              className="rounded-md border border-line bg-canvas px-2 py-1 text-[11px] font-medium text-ink focus:border-forest focus:outline-none disabled:opacity-50"
                            >
                              <option value="">Unassigned</option>
                              {faculties.map((fac) => (
                                <option key={fac.facultyId} value={fac.facultyId}>
                                  {fac.facultyName}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5">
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
                          <td className="whitespace-nowrap px-3 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => setPendingRemovalRegNos([entry.registrationNumber])}
                              className="rounded-md border border-danger-border bg-danger-bg px-2 py-1 text-[11px] font-medium text-danger hover:opacity-90"
                            >
                              Remove
                            </button>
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
              <p className="p-5 text-xs text-subtle">
                No roster imports recorded for {semesterTitle} yet.
              </p>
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

      {/* Edit / Add Faculty Modal */}
      <Modal
        open={Boolean(editingFaculty) || isAddingFaculty}
        onClose={() => {
          setEditingFaculty(null);
          setIsAddingFaculty(false);
        }}
        title={
          editingFaculty
            ? `Edit ${editingFaculty.facultyName} (${semesterTitle})`
            : `Add NSS Faculty (${semesterTitle})`
        }
        subtitle="Renaming a faculty automatically updates the faculty name shown on all assigned students' attendance dashboards."
      >
        <form onSubmit={handleSaveFaculty} className="space-y-4">
          <div>
            <label htmlFor="facNameInput" className="label-text text-xs">
              Faculty Name *
            </label>
            <input
              id="facNameInput"
              type="text"
              placeholder="e.g., Dr. BOOPALAN G"
              value={facNameInput}
              onChange={(e) => setFacNameInput(e.target.value)}
              className="input-field py-2 text-sm"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="facPositionInput" className="label-text text-xs">
                Position
              </label>
              <input
                id="facPositionInput"
                type="text"
                placeholder="e.g., NSS Programme Officer"
                value={facPositionInput}
                onChange={(e) => setFacPositionInput(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="facDeptInput" className="label-text text-xs">
                School
              </label>
              <input
                id="facDeptInput"
                type="text"
                placeholder="e.g., SELECT, SCORE, SBST"
                value={facDeptInput}
                onChange={(e) => setFacDeptInput(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label htmlFor="facEmailInput" className="label-text text-xs">
              Faculty Email (Optional)
            </label>
            <input
              id="facEmailInput"
              type="email"
              placeholder="faculty@institution.edu"
              value={facEmailInput}
              onChange={(e) => setFacEmailInput(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => {
                setEditingFaculty(null);
                setIsAddingFaculty(false);
              }}
              className="btn-secondary text-xs"
              disabled={savingFaculty}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingFaculty} className="btn-primary text-xs">
              {savingFaculty ? 'Saving…' : 'Save Faculty'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Remove Student Confirmation Modal */}
      <Modal
        open={pendingRemovalRegNos.length > 0}
        onClose={() => {
          if (!removing) {
            setPendingRemovalRegNos([]);
            setRemoveAttendanceToo(false);
          }
        }}
        title={
          pendingRemovalRegNos.length === 1
            ? `Remove ${pendingRemovalRegNos[0]}?`
            : `Remove ${pendingRemovalRegNos.length} Selected Students?`
        }
        subtitle={`Removes selected students from ${semesterTitle}. Historical data in other semesters is preserved.`}
      >
        <div className="space-y-4">
          {pendingRemovalRegNos.length > 1 && (
            <div className="max-h-32 overflow-y-auto rounded-lg border border-line bg-canvas p-3 font-mono text-xs text-muted">
              {pendingRemovalRegNos.join(', ')}
            </div>
          )}

          <label className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-bg p-3 text-xs text-danger">
            <input
              type="checkbox"
              checked={removeAttendanceToo}
              onChange={(e) => setRemoveAttendanceToo(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-danger-border text-danger focus:ring-danger"
            />
            <span>
              <strong>Also delete attendance records for {semesterTitle}:</strong> Permanently
              remove event attendance entries for{' '}
              {pendingRemovalRegNos.length === 1 ? 'this student' : 'these students'} in{' '}
              {semesterTitle} and adjust event counts.
            </span>
          </label>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => {
                setPendingRemovalRegNos([]);
                setRemoveAttendanceToo(false);
              }}
              className="btn-secondary text-xs"
              disabled={removing}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRemoval()}
              disabled={removing}
              className="rounded-lg bg-danger px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {removing
                ? 'Removing…'
                : `Confirm Remove (${pendingRemovalRegNos.length})`}
            </button>
          </div>
        </div>
      </Modal>
    </AdminLayout>
  );
}

import type { EventStatus, SemesterStatus } from './types';

export const VIT_STUDENT_DOMAIN = '@vitstudent.ac.in';
export const ALLOWED_VIT_EMAIL_DOMAINS = ['@vitstudent.ac.in', '@vit.ac.in'] as const;

/**
 * Standard VIT Vellore Registration Number format:
 * 2 digits (admission year) + 3 uppercase letters (program code) + 4 digits (roll sequence).
 * Example: 23MID0283, 24BCE1042, 22MIS0015
 */
export const VIT_REG_NO_REGEX = /^[0-9]{2}[A-Z]{3}[0-9]{4}$/;

/**
 * Semester ID slug format (lowercase alphanumeric + underscores).
 * Example: fall_2026_27, winter_2026_27
 */
export const SEMESTER_ID_REGEX = /^[a-z0-9_]{3,40}$/;

export const EVENT_STATUSES: readonly EventStatus[] = [
  'Draft',
  'Published',
  'Completed',
  'Archived',
] as const;

export const SEMESTER_STATUSES: readonly SemesterStatus[] = [
  'Active',
  'Upcoming',
  'Completed',
  'Archived',
] as const;

export const EVENT_CATEGORIES: readonly string[] = [
  'Blood Donation',
  'Awareness Rally',
  'Community Service',
  'Environmental Drive',
  'Health & Hygiene Camp',
  'Education & Literacy',
  'Campus Cleanliness',
  'Social Outreach',
  'Other',
] as const;

export function normalizeRegistrationNumber(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidVitRegistrationNumber(input: string): boolean {
  const normalized = normalizeRegistrationNumber(input);
  return VIT_REG_NO_REGEX.test(normalized);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidVitStudentEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  if (!normalized || normalized.includes(' ')) return false;
  const parts = normalized.split('@');
  if (parts.length !== 2) return false;
  const [localPart, domainPart] = parts;
  if (!localPart || localPart.length < 2) return false;
  return (ALLOWED_VIT_EMAIL_DOMAINS as readonly string[]).includes(`@${domainPart}`);
}

export function normalizeSemesterId(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function isValidSemesterId(semesterId: string): boolean {
  return SEMESTER_ID_REGEX.test(semesterId);
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().startsWith(dateStr);
}

export function isValidTime(timeStr: string): boolean {
  if (!timeStr) return true;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(timeStr);
}

/**
 * Parses manual registration number input supporting:
 * - one registration number per line
 * - comma-separated values
 * - tab-separated values (copy-paste from Excel)
 * - semicolon or space-separated entries
 */
export function parseManualRegistrationNumbers(rawInput: string): string[] {
  if (!rawInput || !rawInput.trim()) return [];
  return rawInput
    .split(/[\r\n,;\t\s]+/)
    .map((item) => normalizeRegistrationNumber(item))
    .filter((item) => item.length > 0);
}

/**
 * Deterministic Firestore document ID for attendance records.
 * Guarantees idempotency and prevents duplicate attendance per (eventId, registrationNumber).
 */
export function buildAttendanceDocId(eventId: string, registrationNumber: string): string {
  const cleanEventId = eventId.trim();
  const cleanRegNo = normalizeRegistrationNumber(registrationNumber);
  return `${cleanEventId}_${cleanRegNo}`;
}

/**
 * Deterministic Firestore document ID for materialized student semester summaries.
 */
export function buildStudentSummaryDocId(semesterId: string, registrationNumber: string): string {
  const cleanSem = semesterId.trim().toLowerCase();
  const cleanRegNo = normalizeRegistrationNumber(registrationNumber);
  return `${cleanSem}_${cleanRegNo}`;
}

/**
 * Splits an array into fixed-size chunks for safe Firestore batch processing.
 */
export function chunkArray<T>(items: T[], chunkSize: number): T[][] {
  if (chunkSize <= 0) throw new Error('chunkSize must be positive.');
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

export interface EventPayloadInput {
  eventName?: string;
  description?: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  venue?: string;
  category?: string;
  semesterId?: string;
  semester?: string;
  creditHours?: number | string;
  eligibleForAttendance?: boolean;
  status?: string;
  notes?: string;
}

export interface ValidatedEventPayload {
  eventName: string;
  description: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  venue: string;
  category: string;
  semesterId: string;
  semester: string;
  creditHours: number;
  eligibleForAttendance: boolean;
  status: EventStatus;
  notes: string;
}

export function validateEventPayload(input: EventPayloadInput): {
  valid: boolean;
  errors: string[];
  data?: ValidatedEventPayload;
} {
  const errors: string[] = [];

  const eventName = (input.eventName ?? '').trim();
  const description = (input.description ?? '').trim();
  const eventDate = (input.eventDate ?? '').trim();
  const startTime = (input.startTime ?? '').trim();
  const endTime = (input.endTime ?? '').trim();
  const venue = (input.venue ?? '').trim();
  const category = (input.category ?? 'Community Service').trim() || 'Community Service';
  const semesterId = (input.semesterId ?? 'fall_2026_27').trim().toLowerCase() || 'fall_2026_27';
  const semester = (input.semester ?? 'Fall Semester 2026–27').trim() || 'Fall Semester 2026–27';
  const notes = (input.notes ?? '').trim();
  const creditHours = Number(input.creditHours);
  const status = (input.status ?? 'Draft').trim() as EventStatus;

  if (!eventName || eventName.length < 3) {
    errors.push('Event name is required and must be at least 3 characters.');
  } else if (eventName.length > 150) {
    errors.push('Event name must not exceed 150 characters.');
  }

  if (!eventDate || !isValidIsoDate(eventDate)) {
    errors.push('A valid event date (YYYY-MM-DD) is required.');
  }

  if (!Number.isFinite(creditHours) || creditHours <= 0 || creditHours > 100) {
    errors.push('EXC credit hours must be a positive number between 0.5 and 100.');
  }

  if (startTime && !isValidTime(startTime)) {
    errors.push('Start time must be in HH:MM (24-hour) format.');
  }

  if (endTime && !isValidTime(endTime)) {
    errors.push('End time must be in HH:MM (24-hour) format.');
  }

  if (startTime && endTime && isValidTime(startTime) && isValidTime(endTime) && endTime <= startTime) {
    errors.push('End time must be later than start time.');
  }

  if (!EVENT_STATUSES.includes(status)) {
    errors.push(`Event status must be one of: ${EVENT_STATUSES.join(', ')}.`);
  }

  if (!isValidSemesterId(semesterId)) {
    errors.push('A valid semester ID (e.g., fall_2026_27) is required.');
  }

  if (description.length > 2000) {
    errors.push('Event description must not exceed 2000 characters.');
  }

  if (notes.length > 1000) {
    errors.push('Additional notes must not exceed 1000 characters.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      eventName,
      description,
      eventDate,
      startTime,
      endTime,
      venue,
      category,
      semesterId,
      semester,
      creditHours: Math.round(creditHours * 100) / 100,
      eligibleForAttendance: input.eligibleForAttendance !== false,
      status,
      notes,
    },
  };
}

/**
 * Safely escapes a CSV cell to prevent formula injection (Excel =, +, -, @)
 * and properly quotes values containing commas, quotes, or newlines.
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildCsvContent(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(','));
  // Prefix UTF-8 BOM for seamless Excel compatibility
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

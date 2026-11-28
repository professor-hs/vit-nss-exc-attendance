import fs from 'node:fs';
import path from 'node:path';
import type { HandlerEvent } from '@netlify/functions';
import { describe, expect, it } from 'vitest';
import { GET as vercelFnGet } from '../api/fn';
import { decodeCursor, encodeCursor } from '../netlify/functions/lib/cursor';
import { buildFacultyId } from '../netlify/functions/lib/faculties';
import {
  csvResponse,
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
} from '../netlify/functions/lib/http';
import { enforceRateLimit } from '../netlify/functions/lib/rateLimit';
import { isStudentInSemesterRoster } from '../netlify/functions/lib/summaries';
import { hasAdminPermission, hasEditAccess, isValidAdminRole } from '../shared/roles';
import { DEFAULT_FACULTIES, type StudentRosterEntry } from '../shared/types';
import { buildAttendanceDocId, chunkArray } from '../shared/validation';

describe('Backend Cursor Pagination Codec', () => {
  it('round-trips string and numeric cursor tuples safely', () => {
    const encoded = encodeCursor([87.5, '23MID0283']);
    expect(typeof encoded).toBe('string');
    expect(decodeCursor(encoded)).toEqual([87.5, '23MID0283']);
  });

  it('returns null gracefully on malformed or empty cursors', () => {
    expect(decodeCursor('')).toBeNull();
    expect(decodeCursor(undefined)).toBeNull();
    expect(decodeCursor('!!!not-valid-base64!!!')).toBeNull();
  });
});

describe('Backend Rate Limiter', () => {
  it('permits requests within threshold and blocks bursts with 429', () => {
    const key = `test-rate-limit-${Date.now()}`;
    expect(() => enforceRateLimit(key, 3, 60_000)).not.toThrow();
    expect(() => enforceRateLimit(key, 3, 60_000)).not.toThrow();
    expect(() => enforceRateLimit(key, 3, 60_000)).not.toThrow();

    try {
      enforceRateLimit(key, 3, 60_000);
      expect.fail('Expected 429 HttpError');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).statusCode).toBe(429);
      expect((err as HttpError).code).toBe('RATE_LIMITED');
    }
  });
});

describe('HTTP Response & Error Serialization', () => {
  it('formats structured JSON responses with no-store cache headers', () => {
    const res = jsonResponse(201, { ok: true });
    expect(res.statusCode).toBe(201);
    expect(res.headers?.['Cache-Control']).toBe('no-store');
    expect(JSON.parse(res.body ?? '{}')).toEqual({ ok: true });
  });

  it('formats CSV download responses with attachment headers', () => {
    const res = csvResponse('report.csv', 'a,b\r\n1,2');
    expect(res.statusCode).toBe(200);
    expect(res.headers?.['Content-Disposition']).toContain('report.csv');
  });

  it('maps HttpError cleanly and hides unexpected internal error stack details', () => {
    const errRes = handleError(new HttpError(403, 'Access denied', 'FORBIDDEN'));
    expect(errRes.statusCode).toBe(403);
    expect(JSON.parse(errRes.body ?? '{}').code).toBe('FORBIDDEN');

    const genericRes = handleError(new Error('Database connection string leaked'));
    expect(genericRes.statusCode).toBe(500);
    expect(JSON.parse(genericRes.body ?? '{}').error).not.toContain('connection string');

    const quotaErr = Object.assign(new Error('8 RESOURCE_EXHAUSTED: Quota exceeded.'), { code: 8 });
    const quotaRes = handleError(quotaErr);
    expect(quotaRes.statusCode).toBe(429);
    expect(JSON.parse(quotaRes.body ?? '{}').code).toBe('FIRESTORE_QUOTA_EXCEEDED');

    const timeoutErr = Object.assign(new Error('4 DEADLINE_EXCEEDED'), { code: 4 });
    const timeoutRes = handleError(timeoutErr);
    expect(timeoutRes.statusCode).toBe(503);
    expect(JSON.parse(timeoutRes.body ?? '{}').code).toBe('DATABASE_TEMPORARILY_UNAVAILABLE');
  });
});

describe('2,000+ Student Bulk Attendance Idempotency & Batch Sizing', () => {
  it('generates unique deterministic IDs across 2,500 simulated students with zero collisions', () => {
    const students = Array.from(
      { length: 2500 },
      (_, idx) => `23MID${String(idx + 1).padStart(4, '0')}`
    );
    const ids = students.map((regNo) => buildAttendanceDocId('evt_2026_001', regNo));
    expect(new Set(ids).size).toBe(2500);

    // Verify 200-student chunks keep 2 writes/student (400 writes + 2 metadata = 402) safely < 500
    const batches = chunkArray(students, 200);
    expect(batches.length).toBe(13);
    expect(batches.every((b) => b.length * 2 + 2 <= 500)).toBe(true);
  });
});

describe('Granular Administrator Role Separation (RBAC)', () => {
  it('enforces least-privilege permissions across all 5 admin roles', () => {
    expect(isValidAdminRole('super_admin')).toBe(true);
    expect(isValidAdminRole('editor')).toBe(true);
    expect(isValidAdminRole('read_only_admin')).toBe(true);
    expect(isValidAdminRole('student')).toBe(false);

    expect(hasAdminPermission('super_admin', 'manage_settings')).toBe(true);
    expect(hasAdminPermission('editor', 'manage_events')).toBe(true);
    expect(hasAdminPermission('editor', 'import_roster')).toBe(true);
    expect(hasAdminPermission('editor', 'manage_semesters')).toBe(true);
    expect(hasAdminPermission('editor', 'manage_settings')).toBe(false);
    expect(hasEditAccess('super_admin')).toBe(true);
    expect(hasEditAccess('editor')).toBe(true);
    expect(hasEditAccess('read_only_admin')).toBe(false);
    expect(hasAdminPermission('nss_admin', 'manage_events')).toBe(true);
    expect(hasAdminPermission('nss_admin', 'manage_settings')).toBe(false);
    expect(hasAdminPermission('faculty_coordinator', 'upload_attendance')).toBe(true);
    expect(hasAdminPermission('faculty_coordinator', 'import_roster')).toBe(false);
    expect(hasAdminPermission('attendance_manager', 'upload_attendance')).toBe(true);
    expect(hasAdminPermission('attendance_manager', 'manage_events')).toBe(false);
    expect(hasAdminPermission('read_only_admin', 'view_dashboard')).toBe(true);
    expect(hasAdminPermission('read_only_admin', 'upload_attendance')).toBe(false);
    expect(hasAdminPermission('read_only_admin', 'manage_events')).toBe(false);
    expect(hasAdminPermission(null, 'view_dashboard')).toBe(false);
  });
});

describe('8 NSS Faculties Configuration', () => {
  it('defines 8 ordered default NSS faculty slots with stable IDs', () => {
    expect(DEFAULT_FACULTIES).toHaveLength(8);
    expect(DEFAULT_FACULTIES.map((f) => f.slotNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(DEFAULT_FACULTIES.map((f) => f.facultyId)).toEqual([
      'faculty_1',
      'faculty_2',
      'faculty_3',
      'faculty_4',
      'faculty_5',
      'faculty_6',
      'faculty_7',
      'faculty_8',
    ]);
  });

  it('normalizes faculty IDs cleanly and preserves Fall IDs while scoping new semesters', () => {
    expect(buildFacultyId('faculty_3')).toBe('faculty_3');
    expect(buildFacultyId('Dr. K. Ramesh', 2)).toBe('faculty_2');
    expect(buildFacultyId('Dr. K. Ramesh', 2, 'fall_2026_27')).toBe('faculty_2');
    expect(buildFacultyId('Dr. S. Kavitha')).toBe('faculty_dr_s_kavitha');
    expect(buildFacultyId('Faculty 1', 1, 'winter_2026_27')).toBe('winter_2026_27_faculty_1');
    expect(buildFacultyId('winter_2026_27_faculty_4', 4, 'winter_2026_27')).toBe(
      'winter_2026_27_faculty_4'
    );
  });
});

describe('Strict Semester Roster Isolation', () => {
  const legacyFallStudent: StudentRosterEntry = {
    registrationNumber: '23MID0283',
    studentName: 'Fall Student',
    email: '',
    facultyId: 'faculty_1',
    facultyName: 'Dr. BOOPALAN G',
    isActive: true,
    importedAt: '2026-07-01T00:00:00.000Z',
    importedBy: 'admin',
  };

  const winterOnlyStudent: StudentRosterEntry = {
    registrationNumber: '25BCE0001',
    studentName: 'Winter Student',
    email: '',
    semesterId: 'winter_2025_26',
    semesterIds: ['winter_2025_26'],
    semesterFaculties: {
      winter_2025_26: { facultyId: 'winter_2025_26_faculty_1', facultyName: 'Faculty 1' },
    },
    facultyId: 'winter_2025_26_faculty_1',
    facultyName: 'Faculty 1',
    isActive: true,
    importedAt: '2026-01-10T00:00:00.000Z',
    importedBy: 'admin',
  };

  it('keeps legacy Fall students strictly in Fall and rejects them in Winter (NOT_IN_ROSTER)', () => {
    expect(isStudentInSemesterRoster(legacyFallStudent, 'fall_2026_27')).toBe(true);
    expect(isStudentInSemesterRoster(legacyFallStudent, 'winter_2025_26')).toBe(false);
  });

  it('keeps Winter-only students strictly in Winter and out of Fall', () => {
    expect(isStudentInSemesterRoster(winterOnlyStudent, 'winter_2025_26')).toBe(true);
    expect(isStudentInSemesterRoster(winterOnlyStudent, 'fall_2026_27')).toBe(false);
  });

  it('counts ONLY the 3 Winter EXC attendees out of 186 mixed attendees (155 Fall + 28 non-EXC + 3 Winter EXC)', () => {
    const roster = new Map<string, StudentRosterEntry>();

    // 14 Winter EXC students
    for (let i = 1; i <= 14; i += 1) {
      const regNo = `25WIN${String(i).padStart(4, '0')}`;
      roster.set(regNo, {
        ...winterOnlyStudent,
        registrationNumber: regNo,
      });
    }

    // 155 Fall-only EXC students
    for (let i = 1; i <= 155; i += 1) {
      const regNo = `24FAL${String(i).padStart(4, '0')}`;
      roster.set(regNo, {
        ...legacyFallStudent,
        registrationNumber: regNo,
      });
    }

    // 186 event attendees: 3 Winter EXC + 155 Fall EXC + 28 non-EXC volunteers
    const submittedAttendees = [
      '25WIN0001',
      '25WIN0002',
      '25WIN0003',
      ...Array.from({ length: 155 }, (_, i) => `24FAL${String(i + 1).padStart(4, '0')}`),
      ...Array.from({ length: 28 }, (_, i) => `23NON${String(i + 1).padStart(4, '0')}`),
    ];

    const winterMatched = submittedAttendees.filter((regNo) =>
      isStudentInSemesterRoster(roster.get(regNo), 'winter_2025_26')
    );
    const fallMatched = submittedAttendees.filter((regNo) =>
      isStudentInSemesterRoster(roster.get(regNo), 'fall_2026_27')
    );

    expect(submittedAttendees).toHaveLength(186);
    expect(winterMatched).toEqual(['25WIN0001', '25WIN0002', '25WIN0003']);
    expect(fallMatched).toHaveLength(155);
  });
});

describe('API Payload Guard & SEO Crawl Files', () => {
  it('enforces JSON payload size ceilings with HTTP 413 and sets Vary: Origin', () => {
    const res = jsonResponse(200, { ok: true });
    expect(res.headers?.Vary).toBe('Origin');

    const smallEvent = { body: JSON.stringify({ hello: 'world' }) } as HandlerEvent;
    expect(parseJsonBody<{ hello: string }>(smallEvent, 128)).toEqual({ hello: 'world' });

    const oversizedEvent = { body: JSON.stringify({ data: 'x'.repeat(256) }) } as HandlerEvent;
    try {
      parseJsonBody(oversizedEvent, 64);
      expect.fail('Expected 413 PAYLOAD_TOO_LARGE');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpError);
      expect((err as HttpError).statusCode).toBe(413);
      expect((err as HttpError).code).toBe('PAYLOAD_TOO_LARGE');
    }
  });

  it('publishes sitemap.xml with only the 6 indexable public pages and excludes private routes', () => {
    const sitemap = fs.readFileSync(path.resolve(process.cwd(), 'public/sitemap.xml'), 'utf8');
    const expectedUrls = [
      'https://vit-nss-exc-attendance.netlify.app/',
      'https://vit-nss-exc-attendance.netlify.app/about',
      'https://vit-nss-exc-attendance.netlify.app/contact',
      'https://vit-nss-exc-attendance.netlify.app/privacy',
      'https://vit-nss-exc-attendance.netlify.app/terms',
      'https://vit-nss-exc-attendance.netlify.app/disclaimer',
    ];
    for (const url of expectedUrls) {
      expect(sitemap).toContain(`<loc>${url}</loc>`);
    }
    expect(sitemap).not.toContain('/admin');
    expect(sitemap).not.toContain('/dashboard');
    expect(sitemap).not.toContain('/verify');
    expect(sitemap).not.toContain('/api/');
  });

  it('publishes robots.txt disallowing private routes and referencing canonical sitemap', () => {
    const robots = fs.readFileSync(path.resolve(process.cwd(), 'public/robots.txt'), 'utf8');
    expect(robots).toContain('Disallow: /admin');
    expect(robots).toContain('Disallow: /dashboard');
    expect(robots).toContain('Disallow: /verify');
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Disallow: /.netlify/');
    expect(robots).toContain('Sitemap: https://vit-nss-exc-attendance.netlify.app/sitemap.xml');
  });

  it('dispatches Vercel /api/fn requests cleanly (404 unknown, 401 unauthenticated auth-session)', async () => {
    const unknownRes = await vercelFnGet(
      new Request('https://example.vercel.app/api/fn?__fn=does-not-exist', { method: 'GET' })
    );
    expect(unknownRes.status).toBe(404);
    const unknownBody = (await unknownRes.json()) as { code?: string };
    expect(unknownBody.code).toBe('NOT_FOUND');

    const unauthRes = await vercelFnGet(
      new Request('https://example.vercel.app/api/fn?__fn=auth-session', { method: 'GET' })
    );
    expect(unauthRes.status).toBe(401);
    const unauthBody = (await unauthRes.json()) as { code?: string };
    expect(unauthBody.code).toBe('UNAUTHENTICATED');
  });
});

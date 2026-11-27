import { describe, expect, it } from 'vitest';
import {
  buildAttendanceDocId,
  buildCsvContent,
  buildStudentSummaryDocId,
  chunkArray,
  escapeCsvCell,
  isValidSemesterId,
  isValidVitRegistrationNumber,
  isValidVitStudentEmail,
  normalizeRegistrationNumber,
  normalizeSemesterId,
  parseManualRegistrationNumbers,
  validateEventPayload,
} from '../shared/validation';

describe('VIT Registration Number Validation', () => {
  it('normalizes whitespace and case', () => {
    expect(normalizeRegistrationNumber('  23mid0283  ')).toBe('23MID0283');
  });

  it('accepts valid VIT registration numbers', () => {
    expect(isValidVitRegistrationNumber('23MID0283')).toBe(true);
    expect(isValidVitRegistrationNumber('24bce1042')).toBe(true);
    expect(isValidVitRegistrationNumber(' 22MIS0015 ')).toBe(true);
  });

  it('rejects invalid VIT registration numbers', () => {
    expect(isValidVitRegistrationNumber('')).toBe(false);
    expect(isValidVitRegistrationNumber('23MID283')).toBe(false);
    expect(isValidVitRegistrationNumber('2023MID0283')).toBe(false);
    expect(isValidVitRegistrationNumber('23MI02834')).toBe(false);
    expect(isValidVitRegistrationNumber('INVALID123')).toBe(false);
  });
});

describe('VIT Email Domain Validation', () => {
  it('accepts official @vitstudent.ac.in and @vit.ac.in emails', () => {
    expect(isValidVitStudentEmail('student.name2023@vitstudent.ac.in')).toBe(true);
    expect(isValidVitStudentEmail('  23MID0283@VITSTUDENT.AC.IN ')).toBe(true);
    expect(isValidVitStudentEmail('vitnss@vit.ac.in')).toBe(true);
    expect(isValidVitStudentEmail('faculty@VIT.AC.IN')).toBe(true);
  });

  it('rejects personal Gmail and external institutional domains', () => {
    expect(isValidVitStudentEmail('student@gmail.com')).toBe(false);
    expect(isValidVitStudentEmail('student@vitstudent.ac.in.evil.com')).toBe(false);
    expect(isValidVitStudentEmail('student@othervitstudent.ac.in')).toBe(false);
    expect(isValidVitStudentEmail('student@othervit.ac.in')).toBe(false);
    expect(isValidVitStudentEmail('')).toBe(false);
  });
});

describe('Scalability Helpers: Batch Chunking, Deterministic IDs & Semesters', () => {
  it('parses newline, comma, semicolon, and Excel tab-separated entries', () => {
    const raw = `
      23mid0283
      23MID0291, 23mid0302
      23MID0310\t24BCE0012; 22MIS0099
    `;
    expect(parseManualRegistrationNumbers(raw)).toEqual([
      '23MID0283',
      '23MID0291',
      '23MID0302',
      '23MID0310',
      '24BCE0012',
      '22MIS0099',
    ]);
  });

  it('builds deterministic attendance and student summary document IDs', () => {
    expect(buildAttendanceDocId('evt_2026_001', ' 23mid0283 ')).toBe('evt_2026_001_23MID0283');
    expect(buildStudentSummaryDocId('fall_2026_27', ' 23mid0283 ')).toBe('fall_2026_27_23MID0283');
  });

  it('chunks 2,050 student records cleanly into safe 200-record batches', () => {
    const items = Array.from({ length: 2050 }, (_, i) => i);
    const chunks = chunkArray(items, 200);
    expect(chunks.length).toBe(11);
    expect(chunks[0].length).toBe(200);
    expect(chunks[10].length).toBe(50);
  });

  it('normalizes and validates semester IDs', () => {
    expect(normalizeSemesterId('Fall Semester 2026–27')).toBe('fall_semester_2026_27');
    expect(isValidSemesterId('fall_2026_27')).toBe(true);
    expect(isValidSemesterId('winter_2026_27')).toBe(true);
    expect(isValidSemesterId('INVALID ID!')).toBe(false);
  });
});

describe('Event Payload Validation', () => {
  it('validates a well-formed event payload with semesterId', () => {
    const res = validateEventPayload({
      eventName: 'Blood Donation Camp',
      description: 'Annual NSS camp',
      eventDate: '2026-12-14',
      startTime: '09:00',
      endTime: '14:00',
      venue: 'Anna Auditorium',
      category: 'Blood Donation',
      semesterId: 'fall_2026_27',
      semester: 'Fall Semester 2026–27',
      creditHours: 3,
      status: 'Published',
    });
    expect(res.valid).toBe(true);
    expect(res.data?.creditHours).toBe(3);
    expect(res.data?.semesterId).toBe('fall_2026_27');
  });

  it('rejects non-positive credit hours and inverted time range', () => {
    const res = validateEventPayload({
      eventName: 'Awareness Rally',
      eventDate: '2026-12-18',
      startTime: '15:00',
      endTime: '13:00',
      creditHours: 0,
      status: 'Published',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Safe CSV Escaping & Building', () => {
  it('neutralizes spreadsheet formula injection characters', () => {
    expect(escapeCsvCell('=CMD()')).toBe("'=CMD()");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('Blood Donation, Phase 1')).toBe('"Blood Donation, Phase 1"');
  });

  it('prefixes UTF-8 BOM for Excel compatibility', () => {
    const csv = buildCsvContent(['RegNo', 'Hours'], [['23MID0283', 3]]);
    expect(csv.startsWith('\uFEFFRegNo,Hours\r\n23MID0283,3')).toBe(true);
  });
});

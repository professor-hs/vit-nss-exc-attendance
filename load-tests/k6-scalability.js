/**
 * k6 Load Testing Suite — NSS EXC Attendance Management System (VIT Vellore)
 *
 * Tests staged concurrency profiles (100, 250, 500, 1,000 simulated concurrent users)
 * against a STAGING deployment using synthetic test tokens.
 *
 * IMPORTANT:
 * - NEVER run automated mass login requests against actual VIT accounts.
 * - Use a Firebase Auth Emulator or synthetic staging student/admin ID token.
 *
 * Usage:
 *   # 100 concurrent simulated users
 *   k6 run -e BASE_URL=https://staging--your-site.netlify.app -e TARGET_VUS=100 -e STAGING_STUDENT_TOKEN=... load-tests/k6-scalability.js
 *
 *   # Ramp across 100 -> 250 -> 500 -> 1000 concurrent VUs
 *   k6 run -e BASE_URL=https://staging--your-site.netlify.app -e PROFILE=full_ramp -e STAGING_STUDENT_TOKEN=... load-tests/k6-scalability.js
 */

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8888';
const STUDENT_TOKEN = __ENV.STAGING_STUDENT_TOKEN || '';
const ADMIN_TOKEN = __ENV.STAGING_ADMIN_TOKEN || '';
const SEMESTER_ID = __ENV.SEMESTER_ID || 'fall_2026_27';
const TARGET_VUS = Number(__ENV.TARGET_VUS || 100);
const PROFILE = __ENV.PROFILE || 'single_tier';

const apiErrorRate = new Rate('api_errors');
const summaryLatency = new Trend('student_summary_duration_ms');
const attendanceLatency = new Trend('student_attendance_duration_ms');
const landingLatency = new Trend('landing_page_duration_ms');

export const options =
  PROFILE === 'full_ramp'
    ? {
        stages: [
          { duration: '30s', target: 100 },
          { duration: '1m', target: 100 },
          { duration: '30s', target: 250 },
          { duration: '1m', target: 250 },
          { duration: '30s', target: 500 },
          { duration: '1m', target: 500 },
          { duration: '30s', target: 1000 },
          { duration: '1m', target: 1000 },
          { duration: '30s', target: 0 },
        ],
        thresholds: {
          http_req_failed: ['rate<0.02'],
          api_errors: ['rate<0.01'],
          landing_page_duration_ms: ['p(95)<800'],
          student_summary_duration_ms: ['p(95)<1200'],
          student_attendance_duration_ms: ['p(95)<1200'],
        },
      }
    : {
        stages: [
          { duration: '20s', target: TARGET_VUS },
          { duration: '1m', target: TARGET_VUS },
          { duration: '20s', target: 0 },
        ],
        thresholds: {
          http_req_failed: ['rate<0.02'],
          api_errors: ['rate<0.01'],
          landing_page_duration_ms: ['p(95)<800'],
          student_summary_duration_ms: ['p(95)<1200'],
          student_attendance_duration_ms: ['p(95)<1200'],
        },
      };

export default function () {
  // 1. Static CDN Landing Page Request
  group('CDN Landing Page', () => {
    const res = http.get(`${BASE_URL}/`);
    landingLatency.add(res.timings.duration);
    const ok = check(res, {
      'landing status is 200': (r) => r.status === 200,
      'contains portal title': (r) => r.body && r.body.includes('Service to the Society'),
    });
    apiErrorRate.add(!ok);
  });

  // 2. Authenticated Student Dashboard Read Flow (O(1) Summary + Cursor-Paginated Attendance)
  if (STUDENT_TOKEN) {
    const headers = {
      Authorization: `Bearer ${STUDENT_TOKEN}`,
    };

    group('Student O(1) Summary', () => {
      const res = http.get(
        `${BASE_URL}/.netlify/functions/get-student-summary?semesterId=${SEMESTER_ID}`,
        { headers }
      );
      summaryLatency.add(res.timings.duration);
      const ok = check(res, {
        'summary status is 200': (r) => r.status === 200,
      });
      apiErrorRate.add(!ok);
    });

    group('Student Cursor-Paginated Attendance', () => {
      const res = http.get(
        `${BASE_URL}/.netlify/functions/get-student-attendance?semesterId=${SEMESTER_ID}&pageSize=25`,
        { headers }
      );
      attendanceLatency.add(res.timings.duration);
      const ok = check(res, {
        'attendance status is 200': (r) => r.status === 200,
      });
      apiErrorRate.add(!ok);
    });
  }

  // 3. Optional Admin Dashboard Cached Read Flow (sampled at 5% of VUs)
  if (ADMIN_TOKEN && Math.random() < 0.05) {
    const headers = {
      Authorization: `Bearer ${ADMIN_TOKEN}`,
    };
    group('Admin Cached Dashboard', () => {
      const res = http.get(
        `${BASE_URL}/.netlify/functions/get-admin-dashboard?semesterId=${SEMESTER_ID}`,
        { headers }
      );
      const ok = check(res, {
        'admin dashboard status is 200': (r) => r.status === 200,
      });
      apiErrorRate.add(!ok);
    });
  }

  sleep(1);
}

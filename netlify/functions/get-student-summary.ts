import type { Handler } from '@netlify/functions';
import { computePercentageFromCounters } from '../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type StudentAttendanceSummary,
  type StudentRosterEntry,
} from '../../shared/types';
import { normalizeRegistrationNumber } from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { listSemesters } from './lib/semesters';
import { getOrMaterializeStudentSummary } from './lib/summaries';

/**
 * Fast O(1) Student Dashboard Summary Endpoint:
 * Reads ONLY the student's materialized `studentSummaries/{semesterId}_{regNo}` doc
 * and `semesters/{semesterId}` doc — never downloads or scans the full attendance database.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event, {
      requireVerifiedStudent: true,
    });

    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const [policy, semesters] = await Promise.all([
      getAttendancePolicy(),
      listSemesters(),
    ]);

    const semesterId =
      event.queryStringParameters?.semesterId?.trim().toLowerCase() ||
      policy.activeSemesterId;

    let targetRegNo: string;
    let targetEmail: string;
    let isVerified = true;
    let linkedUid: string | null = authCtx.uid;

    if (authCtx.isAdmin && requestedRegNo) {
      targetRegNo = normalizeRegistrationNumber(requestedRegNo);
      targetEmail = '';
      linkedUid = null;
      isVerified = false;
    } else {
      if (!authCtx.userProfile.registrationNumber) {
        throw new HttpError(
          403,
          'Please verify your VIT Registration Number first.',
          'STUDENT_NOT_VERIFIED'
        );
      }
      targetRegNo = authCtx.userProfile.registrationNumber;
      targetEmail = authCtx.email;
    }

    // Fetch single roster doc (O(1)) + semester eligible events in parallel so faculty name
    // and total conducted credit hours are always live and exact
    const db = getAdminDb();
    const [rosterSnap, eventsSnap] = await Promise.all([
      db.collection('studentRoster').doc(targetRegNo).get(),
      db
        .collection('events')
        .where('semesterId', '==', semesterId)
        .select('status', 'eligibleForAttendance', 'creditHours')
        .get(),
    ]);

    const eligibleStatuses = new Set(
      policy.eligibleStatuses.length > 0 ? policy.eligibleStatuses : ['Published', 'Completed']
    );
    let totalCreditHoursConducted = 0;
    let liveEligibleEventCount = 0;
    eventsSnap.docs.forEach((doc) => {
      const status = doc.get('status') as string;
      const eligibleFlag = doc.get('eligibleForAttendance') as boolean | undefined;
      if (eligibleStatuses.has(status as never) && eligibleFlag !== false) {
        liveEligibleEventCount += 1;
        totalCreditHoursConducted += Number(doc.get('creditHours')) || 0;
      }
    });
    totalCreditHoursConducted = Math.round(totalCreditHoursConducted * 100) / 100;

    const rosterData = rosterSnap.exists ? (rosterSnap.data() as StudentRosterEntry) : undefined;
    if (authCtx.isAdmin && requestedRegNo) {
      targetEmail = rosterData?.email ?? '';
      linkedUid = rosterData?.linkedUid ?? null;
      isVerified = Boolean(linkedUid);
    }

    const semesterFaculty = rosterData?.semesterFaculties?.[semesterId];
    const isLegacyFall =
      semesterId === DEFAULT_SEMESTER_ID &&
      (!rosterData?.semesterId || rosterData.semesterId === DEFAULT_SEMESTER_ID);
    const isDirectRosterSem = rosterData?.semesterId === semesterId;

    const rosterFacultyId =
      semesterFaculty?.facultyId ||
      (isLegacyFall || isDirectRosterSem ? rosterData?.facultyId : '') ||
      (semesterId === policy.activeSemesterId ? authCtx.userProfile.facultyId || '' : '');
    const rosterFacultyName =
      semesterFaculty?.facultyName ||
      (isLegacyFall || isDirectRosterSem ? rosterData?.facultyName : '') ||
      (semesterId === policy.activeSemesterId ? authCtx.userProfile.facultyName || '' : '');
    const rosterStudentName =
      rosterData?.studentName || authCtx.userProfile.displayName || '';

    const summaryDoc = await getOrMaterializeStudentSummary({
      registrationNumber: targetRegNo,
      email: targetEmail,
      semesterId,
      policy,
      isVerified,
      linkedUid,
      studentName: rosterStudentName,
      facultyId: rosterFacultyId || undefined,
      facultyName: rosterFacultyName || undefined,
    });

    const computed = computePercentageFromCounters({
      eventsAttended: summaryDoc.eventsAttended,
      eligibleEventCount: summaryDoc.eligibleEventCount,
      totalCreditHours: summaryDoc.totalCreditHours,
      policy,
    });

    const summary: StudentAttendanceSummary = {
      registrationNumber: targetRegNo,
      studentName: rosterStudentName || summaryDoc.studentName || '',
      email: summaryDoc.email || targetEmail,
      facultyId: rosterFacultyId || summaryDoc.facultyId || '',
      facultyName: rosterFacultyName || summaryDoc.facultyName || '',
      semesterId: summaryDoc.semesterId,
      semester: summaryDoc.semesterName,
      totalEventsConducted: Math.max(liveEligibleEventCount, summaryDoc.eligibleEventCount),
      eventsAttended: summaryDoc.eventsAttended,
      totalCreditHoursEarned: summaryDoc.totalCreditHours,
      totalCreditHoursConducted: Math.max(totalCreditHoursConducted, summaryDoc.totalCreditHours),
      attendancePercentage: computed.attendancePercentage,
      numerator: computed.numerator,
      denominator: computed.denominator,
      calculationMode: policy.calculationMode,
      policyExplanation: computed.policyExplanation,
      minimumAttendancePercent: policy.minimumAttendancePercent,
      lastUpdated: summaryDoc.lastUpdated,
    };

    return jsonResponse(200, { summary, policy, semesters });
  } catch (err) {
    return handleError(err);
  }
};

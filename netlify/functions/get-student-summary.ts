import type { Handler } from '@netlify/functions';
import { computePercentageFromCounters } from '../../shared/attendancePolicy';
import type { StudentAttendanceSummary } from '../../shared/types';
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

    // Fetch single roster doc (O(1)) so assigned NSS Faculty name is always live & authoritative
    const rosterSnap = await getAdminDb().collection('studentRoster').doc(targetRegNo).get();
    const rosterData = rosterSnap.exists ? rosterSnap.data() : undefined;
    if (authCtx.isAdmin && requestedRegNo) {
      targetEmail = (rosterData?.email as string | undefined) ?? '';
      linkedUid = (rosterData?.linkedUid as string | null | undefined) ?? null;
      isVerified = Boolean(linkedUid);
    }

    const rosterFacultyId =
      (rosterData?.facultyId as string | undefined) || authCtx.userProfile.facultyId || '';
    const rosterFacultyName =
      (rosterData?.facultyName as string | undefined) || authCtx.userProfile.facultyName || '';
    const rosterStudentName =
      (rosterData?.studentName as string | undefined) || authCtx.userProfile.displayName || '';

    const summaryDoc = await getOrMaterializeStudentSummary({
      registrationNumber: targetRegNo,
      email: targetEmail,
      semesterId,
      policy,
      isVerified,
      linkedUid,
      studentName: rosterStudentName,
      facultyId: rosterFacultyId,
      facultyName: rosterFacultyName,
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
      totalEventsConducted: summaryDoc.eligibleEventCount,
      eventsAttended: summaryDoc.eventsAttended,
      totalCreditHoursEarned: summaryDoc.totalCreditHours,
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

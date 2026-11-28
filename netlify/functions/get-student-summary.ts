import type { Handler } from '@netlify/functions';
import { computePercentageFromCounters } from '../../shared/attendancePolicy';
import {
  DEFAULT_SEMESTER_ID,
  type StudentAttendanceSummary,
  type StudentRosterEntry,
} from '../../shared/types';
import {
  isValidVitRegistrationNumber,
  normalizeRegistrationNumber,
} from '../../shared/validation';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { enforceRateLimit } from './lib/rateLimit';
import { listSemesters } from './lib/semesters';
import { getOrMaterializeStudentSummary, isStudentInSemesterRoster } from './lib/summaries';

/**
 * Fast O(1) Student Dashboard Summary Endpoint:
 * Allows any authenticated VIT Google user (@vitstudent.ac.in / @vit.ac.in) or Admin
 * to look up any student's EXC credit hours and summary by registration number.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event);
    enforceRateLimit(`student-summary:${authCtx.uid}`, 120, 5 * 60 * 1000);

    const requestedRegNo = event.queryStringParameters?.registrationNumber?.trim();
    const [policy, semesters] = await Promise.all([
      getAttendancePolicy(),
      listSemesters(),
    ]);

    const semesterId =
      event.queryStringParameters?.semesterId?.trim().toLowerCase() ||
      policy.activeSemesterId;

    const targetRegNo = requestedRegNo
      ? normalizeRegistrationNumber(requestedRegNo)
      : authCtx.userProfile.registrationNumber
        ? normalizeRegistrationNumber(authCtx.userProfile.registrationNumber)
        : '';

    if (!targetRegNo) {
      throw new HttpError(
        400,
        'Please enter a VIT Registration Number to view attendance.',
        'MISSING_REG_NO'
      );
    }

    if (!isValidVitRegistrationNumber(targetRegNo)) {
      throw new HttpError(
        400,
        'Invalid VIT Registration Number format. Expected format like 23MID0283 or 25BBA0017.',
        'INVALID_FORMAT'
      );
    }

    // Fetch single roster doc (O(1)) + semester eligible events in parallel
    const db = getAdminDb();
    const [rosterSnap, eventsSnap] = await Promise.all([
      db.collection('studentRoster').doc(targetRegNo).get(),
      db
        .collection('events')
        .where('semesterId', '==', semesterId)
        .select('status', 'eligibleForAttendance', 'creditHours')
        .get(),
    ]);

    if (!rosterSnap.exists && !authCtx.isAdmin) {
      throw new HttpError(
        404,
        'This registration number was not found in NSS EXC student database. Please contact your NSS Student coordinator.',
        'NOT_FOUND_IN_ROSTER'
      );
    }

    const rosterData = rosterSnap.exists ? (rosterSnap.data() as StudentRosterEntry) : undefined;
    if (rosterData && rosterData.isActive === false && !authCtx.isAdmin) {
      throw new HttpError(
        403,
        'This student roster record is currently inactive. Please contact your NSS Student coordinator.',
        'INACTIVE_ROSTER_RECORD'
      );
    }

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

    const targetEmail = rosterData?.email ?? '';
    const linkedUid = rosterData?.linkedUid ?? null;
    const isVerified = Boolean(linkedUid);

    const semesterFaculty = rosterData?.semesterFaculties?.[semesterId];
    const isLegacyFall =
      semesterId === DEFAULT_SEMESTER_ID &&
      (!rosterData?.semesterId || rosterData.semesterId === DEFAULT_SEMESTER_ID);
    const isDirectRosterSem = rosterData?.semesterId === semesterId;

    const rosterFacultyId =
      semesterFaculty?.facultyId ||
      (isLegacyFall || isDirectRosterSem ? rosterData?.facultyId : '') ||
      '';
    const rosterFacultyName =
      semesterFaculty?.facultyName ||
      (isLegacyFall || isDirectRosterSem ? rosterData?.facultyName : '') ||
      '';
    const rosterStudentName = rosterData?.studentName || '';
    const isEnrolledInSelectedSemester = isStudentInSemesterRoster(rosterData, semesterId);
    const matchedSemObj = semesters.find((s) => s.semesterId === semesterId);

    // Only materialize a Firestore studentSummaries doc if this student is actually enrolled in `semesterId`
    // (prevents creating stray summary docs in Winter when a Fall student browses semesters!)
    const summaryDoc = isEnrolledInSelectedSemester
      ? await getOrMaterializeStudentSummary({
          registrationNumber: targetRegNo,
          email: targetEmail,
          semesterId,
          policy,
          isVerified,
          linkedUid,
          studentName: rosterStudentName,
          facultyId: rosterFacultyId || undefined,
          facultyName: rosterFacultyName || undefined,
        })
      : {
          summaryId: `${semesterId}_${targetRegNo}`,
          registrationNumber: targetRegNo,
          studentName: rosterStudentName,
          email: targetEmail,
          facultyId: '',
          facultyName: '',
          semesterId,
          semesterName: matchedSemObj?.semesterName ?? semesterId,
          isActive: false,
          isVerified: false,
          linkedUid: null,
          eventsAttended: 0,
          totalCreditHours: 0,
          eligibleEventCount: liveEligibleEventCount,
          attendancePercentage: 0,
          lastUpdated: new Date().toISOString(),
        };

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

    return jsonResponse(200, {
      summary,
      studentProfile: {
        registrationNumber: targetRegNo,
        studentName: rosterStudentName || summaryDoc.studentName || '',
        programme: rosterData?.programme || '',
        department: rosterData?.department || '',
        academicYear: rosterData?.academicYear || '',
        facultyName: rosterFacultyName || summaryDoc.facultyName || '',
      },
      policy,
      semesters,
    });
  } catch (err) {
    return handleError(err);
  }
};

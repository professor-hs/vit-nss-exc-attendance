import type { Handler } from '@netlify/functions';
import type { SessionResponse, StudentRosterEntry } from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, jsonResponse, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { listSemesters } from './lib/semesters';

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event);
    const [policy, semesters] = await Promise.all([
      getAttendancePolicy(),
      listSemesters(),
    ]);

    let userProfile = authCtx.userProfile;
    if (userProfile.isVerified && userProfile.registrationNumber) {
      const rosterSnap = await getAdminDb()
        .collection('studentRoster')
        .doc(userProfile.registrationNumber)
        .get();
      if (rosterSnap.exists) {
        const roster = rosterSnap.data() as StudentRosterEntry;
        userProfile = {
          ...userProfile,
          displayName: roster.studentName || userProfile.displayName,
          programme: roster.programme || userProfile.programme || '',
          facultyId: roster.facultyId || userProfile.facultyId || null,
          facultyName: roster.facultyName || userProfile.facultyName || '',
          department: roster.department || userProfile.department,
          academicYear: roster.academicYear || userProfile.academicYear,
        };
      }
    }

    const response: SessionResponse = {
      user: userProfile,
      policy,
      semesters,
      isAdmin: authCtx.isAdmin,
      adminRole: authCtx.adminRole,
    };

    return jsonResponse(200, response);
  } catch (err) {
    return handleError(err);
  }
};

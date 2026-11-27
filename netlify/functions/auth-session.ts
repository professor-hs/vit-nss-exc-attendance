import type { Handler } from '@netlify/functions';
import type { SessionResponse } from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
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

    const response: SessionResponse = {
      user: authCtx.userProfile,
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

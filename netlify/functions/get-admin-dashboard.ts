import type { Handler } from '@netlify/functions';
import { authenticateRequest } from './lib/authMiddleware';
import { handleError, jsonResponse, requireMethod } from './lib/http';
import { getAttendancePolicy } from './lib/policy';
import { computeAdminDashboardData } from './lib/summaries';

/**
 * Scalable Admin Dashboard Endpoint:
 * Uses Firestore `.count()` aggregations, maintained event counters, indexed
 * `studentSummaries` bucket counts, and `dashboardStats` caching —
 * NEVER downloads 2,000+ students' full attendance histories.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    await authenticateRequest(event, { requireAdmin: true });

    const policy = await getAttendancePolicy();
    const semesterId =
      event.queryStringParameters?.semesterId?.trim().toLowerCase() ||
      policy.activeSemesterId;
    const dateFrom = event.queryStringParameters?.dateFrom?.trim() || undefined;
    const dateTo = event.queryStringParameters?.dateTo?.trim() || undefined;
    const forceRefresh = event.queryStringParameters?.refresh === '1';

    const dashboard = await computeAdminDashboardData({
      semesterId: semesterId === 'all' ? 'ALL' : semesterId,
      policy,
      dateFrom,
      dateTo,
      forceRefresh,
    });

    return jsonResponse(200, dashboard);
  } catch (err) {
    return handleError(err);
  }
};

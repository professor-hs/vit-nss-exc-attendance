import type { Handler } from '@netlify/functions';
import type { NssEvent } from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, jsonResponse, requireMethod } from './lib/http';
import { ensureSemesterExcReconciled } from './lib/summaries';

/**
 * Scalable event listing:
 * Uses maintained EXC-only `attendanceCount` and `totalHoursDistributed` on each event document.
 * Automatically reconciles any legacy non-EXC / cross-semester attendance pollution once per semester.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    const authCtx = await authenticateRequest(event);
    const db = getAdminDb();

    const statusParam = event.queryStringParameters?.status?.trim();
    const semesterIdParam = event.queryStringParameters?.semesterId?.trim().toLowerCase();

    if (authCtx.isAdmin) {
      await ensureSemesterExcReconciled(semesterIdParam || 'all');
    }

    let query: FirebaseFirestore.Query = db.collection('events');

    if (semesterIdParam && semesterIdParam !== 'all') {
      query = query.where('semesterId', '==', semesterIdParam);
    }

    if (!authCtx.isAdmin) {
      query = query.where('status', 'in', ['Published', 'Completed']);
    } else if (statusParam && statusParam !== 'ALL') {
      query = query.where('status', '==', statusParam);
    }

    const eventsSnap = await query.get();
    const events: NssEvent[] = eventsSnap.docs.map((doc) => {
      const data = doc.data() as NssEvent;
      return {
        ...data,
        eventId: data.eventId || doc.id,
        semesterId: data.semesterId || 'fall_2026_27',
        attendanceCount: Number(data.attendanceCount ?? 0),
        totalHoursDistributed: Number(data.totalHoursDistributed ?? 0),
      };
    });

    events.sort((a, b) => {
      const dateCmp = (b.eventDate || '').localeCompare(a.eventDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '');
    });

    return jsonResponse(200, { events });
  } catch (err) {
    return handleError(err);
  }
};

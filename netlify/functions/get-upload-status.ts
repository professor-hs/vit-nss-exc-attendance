import type { Handler } from '@netlify/functions';
import type { AttendanceUploadLog, UploadBatchDoc } from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
import { getAdminDb } from './lib/firebaseAdmin';
import { handleError, HttpError, jsonResponse, requireMethod } from './lib/http';

export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['GET']);
    await authenticateRequest(event, { requireAdmin: true });

    const uploadId = event.queryStringParameters?.uploadId?.trim();
    const semesterId = event.queryStringParameters?.semesterId?.trim().toLowerCase();
    const db = getAdminDb();

    if (!uploadId) {
      // Return ALL attendance upload jobs for the requested semester (up to 250)
      let uploadsQuery: FirebaseFirestore.Query = db.collection('attendanceUploads');
      if (semesterId && semesterId !== 'all') {
        uploadsQuery = uploadsQuery.where('semesterId', '==', semesterId);
      }

      const recentSnap = await uploadsQuery
        .orderBy('timestamp', 'desc')
        .limit(250)
        .get();

      const uploads: AttendanceUploadLog[] = recentSnap.docs.map((doc) => ({
        ...(doc.data() as AttendanceUploadLog),
        uploadId: doc.id,
      }));
      return jsonResponse(200, { uploads });
    }

    const uploadRef = db.collection('attendanceUploads').doc(uploadId);
    const [uploadSnap, failedBatchesSnap] = await Promise.all([
      uploadRef.get(),
      uploadRef.collection('batches').where('status', '==', 'failed').get(),
    ]);

    if (!uploadSnap.exists) {
      throw new HttpError(404, 'Upload job not found.', 'UPLOAD_NOT_FOUND');
    }

    const uploadJob: AttendanceUploadLog = {
      ...(uploadSnap.data() as AttendanceUploadLog),
      uploadId: uploadSnap.id,
    };

    const failedBatchDetails = failedBatchesSnap.docs.map((doc) => {
      const b = doc.data() as UploadBatchDoc;
      return {
        batchIndex: b.batchIndex,
        count: b.registrationNumbers.length,
        attempts: b.attempts,
        lastError: b.lastError ?? 'Unknown batch error',
      };
    });

    return jsonResponse(200, {
      uploadJob,
      failedBatchDetails,
    });
  } catch (err) {
    return handleError(err);
  }
};

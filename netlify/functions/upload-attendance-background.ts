import type { Handler } from '@netlify/functions';
import type { UploadBatchDoc } from '../../shared/types';
import { authenticateRequest } from './lib/authMiddleware';
import { processSingleUploadBatch } from './lib/bulkUploadProcessor';
import { getAdminDb } from './lib/firebaseAdmin';
import {
  handleError,
  HttpError,
  jsonResponse,
  parseJsonBody,
  requireMethod,
} from './lib/http';

interface BackgroundUploadRequest {
  uploadId?: string;
}

/**
 * Netlify Background Function (`*-background.ts`):
 * Automatically returns HTTP 202 immediately on Netlify and processes
 * up to 15 minutes of high-volume attendance upload batches (2,000–10,000+ students)
 * asynchronously while updating live progress on `attendanceUploads/{uploadId}`.
 */
export const handler: Handler = async (event) => {
  try {
    requireMethod(event, ['POST']);
    await authenticateRequest(event, { requireAdmin: true });

    const body = parseJsonBody<BackgroundUploadRequest>(event);
    const uploadId = (body.uploadId ?? '').trim();
    if (!uploadId) {
      throw new HttpError(400, 'uploadId is required.', 'MISSING_UPLOAD_ID');
    }

    const db = getAdminDb();
    const batchesSnap = await db
      .collection('attendanceUploads')
      .doc(uploadId)
      .collection('batches')
      .get();

    const pendingIndexes = batchesSnap.docs
      .map((d) => d.data() as UploadBatchDoc)
      .filter((b) => b.status === 'pending' || b.status === 'failed')
      .map((b) => b.batchIndex)
      .sort((a, b) => a - b);

    for (const batchIndex of pendingIndexes) {
      await processSingleUploadBatch(uploadId, batchIndex);
    }

    return jsonResponse(200, {
      uploadId,
      processedBatches: pendingIndexes.length,
    });
  } catch (err) {
    return handleError(err);
  }
};

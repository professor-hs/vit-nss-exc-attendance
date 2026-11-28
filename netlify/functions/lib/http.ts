import type { HandlerEvent, HandlerResponse } from '@netlify/functions';

export class HttpError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, message: string, code = 'ERROR', details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB safety ceiling

export const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Origin',
};

export function jsonResponse(
  statusCode: number,
  body: unknown,
  extraHeaders?: Record<string, string>
): HandlerResponse {
  return {
    statusCode,
    headers: {
      ...BASE_HEADERS,
      ...(extraHeaders ?? {}),
    },
    body: JSON.stringify(body),
  };
}

export function csvResponse(filename: string, csvContent: string): HandlerResponse {
  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
    body: csvContent,
  };
}

export function excelResponse(filename: string, buffer: Buffer): HandlerResponse {
  return {
    statusCode: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
    body: buffer.toString('base64'),
    isBase64Encoded: true,
  };
}

export function parseJsonBody<T>(
  event: HandlerEvent,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): T {
  if (!event.body) {
    throw new HttpError(400, 'Request body is required.', 'EMPTY_BODY');
  }
  if (Buffer.byteLength(event.body, 'utf8') > maxBytes) {
    throw new HttpError(
      413,
      'Request payload exceeds maximum allowed size.',
      'PAYLOAD_TOO_LARGE'
    );
  }
  try {
    return JSON.parse(event.body) as T;
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.', 'INVALID_JSON');
  }
}

export function requireMethod(event: HandlerEvent, allowedMethods: string[]): void {
  if (!allowedMethods.includes(event.httpMethod)) {
    throw new HttpError(
      405,
      `Method ${event.httpMethod} is not allowed. Expected: ${allowedMethods.join(', ')}.`,
      'METHOD_NOT_ALLOWED'
    );
  }
}

export function handleError(err: unknown): HandlerResponse {
  if (err instanceof HttpError) {
    return jsonResponse(err.statusCode, {
      error: err.message,
      code: err.code,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
  }

  console.error('[NSS API Error]', err);

  const errCode =
    typeof err === 'object' && err !== null && 'code' in err
      ? (err as { code?: unknown }).code
      : undefined;
  const errMsg = err instanceof Error ? err.message : '';

  if (
    errCode === 8 ||
    errCode === 'resource-exhausted' ||
    /RESOURCE_EXHAUSTED|Quota exceeded/i.test(errMsg)
  ) {
    return jsonResponse(429, {
      error:
        'Firebase free-tier daily read/write limit has been reached for today. It resets automatically at 1:30 PM IST (midnight Pacific Time).',
      code: 'FIRESTORE_QUOTA_EXCEEDED',
    });
  }

  if (
    errCode === 4 ||
    errCode === 14 ||
    errCode === 'deadline-exceeded' ||
    errCode === 'unavailable' ||
    /DEADLINE_EXCEEDED|UNAVAILABLE|ETIMEDOUT|ECONNRESET/i.test(errMsg)
  ) {
    return jsonResponse(503, {
      error: 'Database request timed out or is temporarily unavailable. Please try again in a few seconds.',
      code: 'DATABASE_TEMPORARILY_UNAVAILABLE',
    });
  }

  if (
    errCode === 9 ||
    errCode === 'failed-precondition' ||
    /requires an index/i.test(errMsg)
  ) {
    return jsonResponse(503, {
      error: 'A required database index is missing or still building. Please try again in a minute.',
      code: 'FIRESTORE_INDEX_REQUIRED',
    });
  }

  const message =
    err instanceof Error && err.message.includes('Firebase Admin SDK credentials')
      ? err.message
      : 'An unexpected server error occurred. Please try again later.';

  return jsonResponse(500, {
    error: message,
    code: 'INTERNAL_SERVER_ERROR',
  });
}

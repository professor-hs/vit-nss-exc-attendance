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

export const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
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

export function parseJsonBody<T>(event: HandlerEvent): T {
  if (!event.body) {
    throw new HttpError(400, 'Request body is required.', 'EMPTY_BODY');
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
  const message =
    err instanceof Error && err.message.includes('Firebase Admin SDK credentials')
      ? err.message
      : 'An unexpected server error occurred. Please try again later.';

  return jsonResponse(500, {
    error: message,
    code: 'INTERNAL_SERVER_ERROR',
  });
}

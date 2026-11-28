import type { Handler, HandlerContext, HandlerEvent, HandlerResponse } from '@netlify/functions';
import { handler as adminSettingsHandler } from '../netlify/functions/admin-settings';
import { handler as archiveEventHandler } from '../netlify/functions/archive-event';
import { handler as authSessionHandler } from '../netlify/functions/auth-session';
import { handler as createEventHandler } from '../netlify/functions/create-event';
import { handler as exportAttendanceHandler } from '../netlify/functions/export-attendance';
import { handler as getAdminDashboardHandler } from '../netlify/functions/get-admin-dashboard';
import { handler as getEventAttendanceHandler } from '../netlify/functions/get-event-attendance';
import { handler as getStudentAttendanceHandler } from '../netlify/functions/get-student-attendance';
import { handler as getStudentRecordsHandler } from '../netlify/functions/get-student-records';
import { handler as getStudentSummaryHandler } from '../netlify/functions/get-student-summary';
import { handler as getUploadStatusHandler } from '../netlify/functions/get-upload-status';
import { handler as importStudentRosterHandler } from '../netlify/functions/import-student-roster';
import { handler as listEventsHandler } from '../netlify/functions/list-events';
import { handler as manageFacultiesHandler } from '../netlify/functions/manage-faculties';
import { handler as manageSemestersHandler } from '../netlify/functions/manage-semesters';
import { handler as updateEventHandler } from '../netlify/functions/update-event';
import { handler as uploadAttendanceHandler } from '../netlify/functions/upload-attendance';
import { handler as uploadAttendanceBackgroundHandler } from '../netlify/functions/upload-attendance-background';
import { handler as verifyStudentHandler } from '../netlify/functions/verify-student';

const HANDLERS: Record<string, Handler> = {
  'admin-settings': adminSettingsHandler,
  'archive-event': archiveEventHandler,
  'auth-session': authSessionHandler,
  'create-event': createEventHandler,
  'export-attendance': exportAttendanceHandler,
  'get-admin-dashboard': getAdminDashboardHandler,
  'get-event-attendance': getEventAttendanceHandler,
  'get-student-attendance': getStudentAttendanceHandler,
  'get-student-records': getStudentRecordsHandler,
  'get-student-summary': getStudentSummaryHandler,
  'get-upload-status': getUploadStatusHandler,
  'import-student-roster': importStudentRosterHandler,
  'list-events': listEventsHandler,
  'manage-faculties': manageFacultiesHandler,
  'manage-semesters': manageSemestersHandler,
  'update-event': updateEventHandler,
  'upload-attendance': uploadAttendanceHandler,
  'upload-attendance-background': uploadAttendanceBackgroundHandler,
  'verify-student': verifyStudentHandler,
};

function resolveFunctionName(url: URL): string {
  const fromQuery = url.searchParams.get('__fn')?.trim();
  if (fromQuery) return fromQuery;

  const match = url.pathname.match(/\/(?:api\/fn|\.netlify\/functions)\/([^/?#]+)/);
  return match?.[1]?.trim() ?? '';
}

async function dispatch(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const fnName = resolveFunctionName(url);
  const targetHandler = HANDLERS[fnName];

  if (!targetHandler) {
    return new Response(
      JSON.stringify({
        error: 'Requested API endpoint was not found.',
        code: 'NOT_FOUND',
      }),
      {
        status: 404,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }

  try {
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const queryStringParameters: Record<string, string> = {};
    const multiValueQueryStringParameters: Record<string, string[]> = {};
    const cleanParams = new URLSearchParams();

    url.searchParams.forEach((value, key) => {
      if (key === '__fn') return;
      cleanParams.append(key, value);
      queryStringParameters[key] = value;
      if (!multiValueQueryStringParameters[key]) {
        multiValueQueryStringParameters[key] = [];
      }
      multiValueQueryStringParameters[key].push(value);
    });

    const method = request.method.toUpperCase();
    const rawBody =
      method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
        ? null
        : await request.text();

    const event: HandlerEvent = {
      rawUrl: request.url,
      rawQuery: cleanParams.toString(),
      path: url.pathname,
      httpMethod: method,
      headers,
      multiValueHeaders: {},
      queryStringParameters,
      multiValueQueryStringParameters,
      body: rawBody && rawBody.length > 0 ? rawBody : null,
      isBase64Encoded: false,
    };

    const context = {
      callbackWaitsForEmptyEventLoop: false,
      functionName: fnName,
      functionVersion: '1',
      invokedFunctionArn: '',
      memoryLimitInMB: '2048',
      awsRequestId: '',
      logGroupName: '',
      logStreamName: '',
      getRemainingTimeInMillis: () => 290_000,
      done: () => undefined,
      fail: () => undefined,
      succeed: () => undefined,
    } as unknown as HandlerContext;

    const result = (await targetHandler(event, context)) as HandlerResponse | void;
    if (!result) {
      return new Response(null, { status: 204 });
    }

    const responseHeaders = new Headers();
    if (result.headers) {
      for (const [k, v] of Object.entries(result.headers)) {
        if (v !== undefined) {
          responseHeaders.set(k, String(v));
        }
      }
    }

    if (result.isBase64Encoded && typeof result.body === 'string') {
      const binary = Buffer.from(result.body, 'base64');
      return new Response(new Uint8Array(binary), {
        status: result.statusCode || 200,
        headers: responseHeaders,
      });
    }

    return new Response(result.body ?? '', {
      status: result.statusCode || 200,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error(`[Vercel API Dispatcher:${fnName}] Unhandled error:`, err);
    return new Response(
      JSON.stringify({
        error: 'An unexpected server error occurred. Please try again later.',
        code: 'INTERNAL_SERVER_ERROR',
      }),
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function POST(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function PUT(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function PATCH(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function DELETE(request: Request): Promise<Response> {
  return dispatch(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return dispatch(request);
}

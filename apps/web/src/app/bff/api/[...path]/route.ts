import { cookies } from 'next/headers';
import type { NextRequest } from 'next/server';
import { verifyAccessToken } from '@/server/auth/access-token';
import { ACCESS_COOKIE } from '@/server/auth/cookies';
import {
  getRequestId,
  isCrossSiteWrite,
  problemResponse,
  toBrowserResponse,
  upstreamHeaders,
} from '@/server/bff/http';
import { findRoute } from '@/server/bff/routes';
import { serviceUrl } from '@/server/config';
import { errorFields, log } from '@/server/log';

/** Checkout is the slowest call: Order retries payment for several seconds before it gives up. */
const TIMEOUT_MS = 20_000;

/**
 * Forwards /bff/api/<path> to the service that owns <path>, with the access token from the
 * cookie. proxy.ts has already refreshed an expired token before this runs.
 */
async function forward(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const started = Date.now();
  const requestId = getRequestId(request.headers);
  const segments = (await params).path;
  const path = `/${segments.map(encodeURIComponent).join('/')}`;
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  const session = await verifyAccessToken(token);

  const respond = async (): Promise<Response> => {
    const route = findRoute(request.method, segments);
    if (!route) return problemResponse('not-found', path, requestId);
    if (isCrossSiteWrite(request)) return problemResponse('forbidden', path, requestId);
    if (route.access !== 'public' && !session) return problemResponse('unauthorized', path, requestId);
    if (route.access === 'admin' && session?.role !== 'admin') return problemResponse('forbidden', path, requestId);

    try {
      const upstream = await fetch(`${serviceUrl(route.service)}${path}${request.nextUrl.search}`, {
        method: request.method,
        headers: upstreamHeaders(request, requestId, session ? token : undefined),
        body: request.body,
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        // Required by Node.js to send a streamed body.
        duplex: 'half',
      } as RequestInit);
      return toBrowserResponse(upstream, requestId);
    } catch (error) {
      log('error', 'service call failed', { requestId, target: route.service, ...errorFields(error) });
      return problemResponse('service-unavailable', path, requestId);
    }
  };

  const response = await respond();
  log('info', 'request', {
    requestId,
    userId: session?.userId,
    method: request.method,
    path,
    status: response.status,
    durationMs: Date.now() - started,
  });
  return response;
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE };

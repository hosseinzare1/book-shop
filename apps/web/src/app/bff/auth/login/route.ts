import { cookies } from 'next/headers';
import type { components } from '@/lib/api/generated/user';
import { setTokenCookies } from '@/server/auth/cookies';
import {
  getRequestId,
  isCrossSiteWrite,
  problemResponse,
  toBrowserResponse,
  upstreamHeaders,
} from '@/server/bff/http';
import { serviceUrl } from '@/server/config';
import { errorFields, log } from '@/server/log';

/** Logs in at User Service, stores the tokens in cookies and returns only the user. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request.headers);
  const instance = '/auth/login';
  if (isCrossSiteWrite(request)) return problemResponse('forbidden', instance, requestId);

  try {
    const upstream = await fetch(`${serviceUrl('user')}/auth/login`, {
      method: 'POST',
      headers: upstreamHeaders(request, requestId),
      body: await request.text(),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      log('info', 'login refused', { requestId, status: upstream.status });
      return toBrowserResponse(upstream, requestId);
    }
    const { user, ...tokens } = (await upstream.json()) as components['schemas']['AuthResultDto'];
    setTokenCookies(await cookies(), tokens);
    log('info', 'login', { requestId, userId: user.id });
    return Response.json({ user }, { headers: { 'cache-control': 'no-store', 'x-request-id': requestId } });
  } catch (error) {
    log('error', 'login failed', { requestId, ...errorFields(error) });
    return problemResponse('service-unavailable', instance, requestId);
  }
}

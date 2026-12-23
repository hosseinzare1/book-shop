import { cookies } from 'next/headers';
import type { components } from '@/lib/api/generated/user';
import { setTokenCookies } from '@/server/auth/cookies';
import { apiUrl } from '@/server/config';
import { errorFields, log } from '@/server/log';
import { getRequestId, isCrossSiteWrite, problemResponse, toBrowserResponse, upstreamHeaders } from './http';

/** Logs in or registers at User Service, stores the tokens in cookies and returns only the user. */
export async function signIn(request: Request, action: 'login' | 'register'): Promise<Response> {
  const requestId = getRequestId(request.headers);
  const instance = `/auth/${action}`;
  if (isCrossSiteWrite(request)) return problemResponse('forbidden', instance, requestId);

  try {
    const upstream = await fetch(`${apiUrl()}${instance}`, {
      method: 'POST',
      headers: upstreamHeaders(request, requestId),
      body: await request.text(),
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      log('info', `${action} refused`, { requestId, status: upstream.status });
      return toBrowserResponse(upstream, requestId);
    }
    const { user, ...tokens } = (await upstream.json()) as components['schemas']['AuthResultDto'];
    setTokenCookies(await cookies(), tokens);
    log('info', action, { requestId, userId: user.id });
    return Response.json(
      { user },
      { status: upstream.status, headers: { 'cache-control': 'no-store', 'x-request-id': requestId } },
    );
  } catch (error) {
    log('error', `${action} failed`, { requestId, ...errorFields(error) });
    return problemResponse('service-unavailable', instance, requestId);
  }
}

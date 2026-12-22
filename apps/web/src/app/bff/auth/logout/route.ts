import { cookies } from 'next/headers';
import { verifyAccessToken } from '@/server/auth/access-token';
import { ACCESS_COOKIE, REFRESH_COOKIE, clearTokenCookies } from '@/server/auth/cookies';
import { refreshTokens } from '@/server/auth/refresh';
import { getRequestId, isCrossSiteWrite, problemResponse } from '@/server/bff/http';
import { serviceUrl } from '@/server/config';
import { errorFields, log } from '@/server/log';

/** Revokes the refresh token at User Service and always removes the cookies. */
export async function POST(request: Request): Promise<Response> {
  const requestId = getRequestId(request.headers);
  if (isCrossSiteWrite(request)) return problemResponse('forbidden', '/auth/logout', requestId);

  const store = await cookies();
  let accessToken = store.get(ACCESS_COOKIE)?.value;
  let refreshToken = store.get(REFRESH_COOKIE)?.value;

  // User Service needs a valid access token to revoke the refresh token.
  if (refreshToken && !(await verifyAccessToken(accessToken))) {
    const result = await refreshTokens(refreshToken, requestId);
    accessToken = result.status === 'refreshed' ? result.tokens.accessToken : undefined;
    refreshToken = result.status === 'refreshed' ? result.tokens.refreshToken : undefined;
  }

  if (accessToken && refreshToken) {
    try {
      const response = await fetch(`${serviceUrl('user')}/auth/logout`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${accessToken}`,
          'content-type': 'application/json',
          'x-request-id': requestId,
        },
        body: JSON.stringify({ refreshToken }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) log('warn', 'refresh token not revoked', { requestId, status: response.status });
    } catch (error) {
      log('error', 'refresh token not revoked', { requestId, ...errorFields(error) });
    }
  }

  clearTokenCookies(store);
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store', 'x-request-id': requestId } });
}

import { serviceUrl } from '../config';
import { errorFields, log } from '../log';
import type { TokenPair } from './cookies';

export type RefreshResult =
  | { status: 'refreshed'; tokens: TokenPair }
  | { status: 'rejected' } // the refresh token is no longer valid: log in again
  | { status: 'unavailable' }; // User Service did not answer: keep the cookies and try later

/**
 * User Service accepts each refresh token only once. A page often sends several requests at
 * the same moment, all with the same old token, so they must share one refresh call. The
 * result is kept a little longer for requests that were already on their way.
 *
 * This works inside one web process. See ADR-0016 for running several replicas.
 */
const KEEP_RESULT_MS = 30_000;
const refreshes = new Map<string, Promise<RefreshResult>>();

export function refreshTokens(refreshToken: string, requestId: string): Promise<RefreshResult> {
  const running = refreshes.get(refreshToken);
  if (running) return running;

  const refresh = callUserService(refreshToken, requestId).then((result) => {
    if (result.status === 'unavailable') refreshes.delete(refreshToken);
    else setTimeout(() => refreshes.delete(refreshToken), KEEP_RESULT_MS).unref();
    return result;
  });
  refreshes.set(refreshToken, refresh);
  return refresh;
}

async function callUserService(refreshToken: string, requestId: string): Promise<RefreshResult> {
  try {
    const response = await fetch(`${serviceUrl('user')}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-request-id': requestId },
      body: JSON.stringify({ refreshToken }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    if (response.ok) {
      log('info', 'session refreshed', { requestId });
      return { status: 'refreshed', tokens: (await response.json()) as TokenPair };
    }
    // 401: unknown, expired or already used. 422: not even a token.
    if (response.status === 401 || response.status === 422) return { status: 'rejected' };
    log('warn', 'token refresh failed', { requestId, status: response.status });
  } catch (error) {
    log('error', 'token refresh failed', { requestId, ...errorFields(error) });
  }
  return { status: 'unavailable' };
}

import { NextResponse, type NextRequest } from 'next/server';
import { verifyAccessToken } from './server/auth/access-token';
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearTokenCookies,
  setTokenCookies,
  type TokenPair,
} from './server/auth/cookies';
import { refreshTokens } from './server/auth/refresh';
import { getRequestId, problemResponse } from './server/bff/http';
import { findRoute } from './server/bff/routes';

/** With everything below them, e.g. /orders/<id>. After the login the visitor returns to the same page. */
const SIGNED_IN_PAGES = ['/checkout', '/orders', '/profile', '/notifications'];

const isUnder = (pathname: string, page: string) => pathname === page || pathname.startsWith(`${page}/`);

/**
 * Runs before every page and BFF request:
 *   1. refreshes an expired access token (the user notices nothing);
 *   2. lets only admins open /admin/** and only signed-in users open SIGNED_IN_PAGES.
 * BFF routes check the role themselves (app/bff/api/[...path]/route.ts).
 */
export async function proxy(request: NextRequest): Promise<Response> {
  const { pathname, search } = request.nextUrl;
  const requestId = getRequestId(request.headers);
  const isBff = pathname.startsWith('/bff/');
  const isAdminPage = isUnder(pathname, '/admin');
  const needsSession = isAdminPage || SIGNED_IN_PAGES.some((page) => isUnder(pathname, page));

  let session = await verifyAccessToken(request.cookies.get(ACCESS_COOKIE)?.value);
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  let newTokens: TokenPair | undefined;
  let mustClear = false;

  if (!session && refreshToken) {
    const result = await refreshTokens(refreshToken, requestId);
    if (result.status === 'refreshed') {
      newTokens = result.tokens;
      session = await verifyAccessToken(newTokens.accessToken);
      // The page or BFF route behind this proxy must see the new token.
      request.cookies.set(ACCESS_COOKIE, newTokens.accessToken);
      request.cookies.set(REFRESH_COOKIE, newTokens.refreshToken);
    } else if (result.status === 'rejected') {
      mustClear = true;
      request.cookies.delete([ACCESS_COOKIE, REFRESH_COOKIE]);
    } else if (isBff && needsLogin(request.method, pathname)) {
      return problemResponse('service-unavailable', pathname, requestId);
    } else if (needsSession) {
      return NextResponse.rewrite(new URL('/unavailable', request.url), { status: 503 });
    }
  }

  const headers = new Headers(request.headers);
  headers.set('x-request-id', requestId);

  let response: NextResponse;
  if (needsSession && !session) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname + search);
    response = NextResponse.redirect(login);
  } else if (isAdminPage && session?.role !== 'admin') {
    response = NextResponse.rewrite(new URL('/forbidden', request.url), { status: 403, request: { headers } });
  } else {
    response = NextResponse.next({ request: { headers } });
  }

  if (newTokens) setTokenCookies(response.cookies, newTokens);
  if (mustClear) clearTokenCookies(response.cookies);
  return response;
}

function needsLogin(method: string, pathname: string): boolean {
  const segments = pathname.split('/').slice(3); // drop "", "bff", "api"
  return findRoute(method, segments)?.access !== 'public';
}

export const config = {
  // Not for static files, covers and health checks. /bff/auth/* manages the cookies itself.
  matcher: ['/((?!_next/|covers/|bff/auth/|health/|favicon.ico|icon.svg).*)'],
};

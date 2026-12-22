import { PROBLEM_BASE } from '@/lib/problem/problem';

const titles = {
  unauthorized: [401, 'Unauthorized'],
  forbidden: [403, 'Forbidden'],
  'not-found': [404, 'Not found'],
  'service-unavailable': [503, 'Service unavailable'],
} as const;

/** An error created by the web app itself, in the same format as the services' errors. */
export function problemResponse(slug: keyof typeof titles, instance: string, requestId: string): Response {
  const [status, title] = titles[slug];
  return Response.json(
    { type: `${PROBLEM_BASE}${slug}`, title, status, instance, requestId },
    {
      status,
      headers: {
        'content-type': 'application/problem+json',
        'cache-control': 'no-store',
        'x-request-id': requestId,
      },
    },
  );
}

/** The caller's X-Request-ID, or a new one. */
export function getRequestId(headers: Headers): string {
  const given = headers.get('x-request-id');
  return given && /^[\w.:-]{1,128}$/.test(given) ? given : crypto.randomUUID();
}

/**
 * CSRF protection for writes, on top of SameSite=Lax cookies: only our own pages may send
 * them. Other apps on localhost count as "same-site", so the cookie rule alone is not enough.
 */
export function isCrossSiteWrite(request: Request): boolean {
  if (request.method === 'GET' || request.method === 'HEAD') return false;
  const site = request.headers.get('sec-fetch-site');
  if (site) return site !== 'same-origin' && site !== 'none';
  const origin = request.headers.get('origin');
  if (!origin) return false; // not a browser (curl), so there is no victim's cookie to abuse
  return !URL.canParse(origin) || new URL(origin).host !== request.headers.get('host');
}

/** Headers passed on to a service. The browser's cookies are never forwarded. */
export function upstreamHeaders(request: Request, requestId: string, accessToken?: string): Headers {
  const headers = new Headers({ 'x-request-id': requestId });
  for (const name of ['accept', 'content-type', 'idempotency-key', 'x-forwarded-for']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  if (accessToken) headers.set('authorization', `Bearer ${accessToken}`);
  return headers;
}

/** Copies a service's answer to the browser, without its other headers. */
export function toBrowserResponse(upstream: Response, requestId: string): Response {
  const headers = new Headers({ 'cache-control': 'no-store', 'x-request-id': requestId });
  for (const name of ['content-type', 'retry-after']) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

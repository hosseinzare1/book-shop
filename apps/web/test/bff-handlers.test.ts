import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET, PATCH } from '@/app/bff/api/[...path]/route';
import { POST as login } from '@/app/bff/auth/login/route';
import { POST as logout } from '@/app/bff/auth/logout/route';
import { POST as register } from '@/app/bff/auth/register/route';
import { GET as ready } from '@/app/health/ready/route';
import { signToken } from './tokens';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) } : undefined),
    set: (name: string, value: string) => jar.set(name, value),
  }),
}));

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  jar.clear();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

function call(handler: typeof GET, method: string, path: string, init: { headers?: Record<string, string>; body?: string } = {}) {
  const request = new NextRequest(`http://localhost:3000/bff/api/${path}`, { method, ...init });
  return handler(request, { params: Promise.resolve({ path: path.split('?')[0]!.split('/').map(decodeURIComponent) }) });
}
const slug = async (response: Response) => ((await response.json()) as { type: string }).type.split('/').pop();

describe('/bff/api', () => {
  it('refuses admin routes without a session or with a customer session, before any service call', async () => {
    const signedOut = await call(GET, 'GET', 'admin/users');
    expect([signedOut.status, await slug(signedOut)]).toEqual([401, 'unauthorized']);

    jar.set('bookshop_access', await signToken({ role: 'customer' }));
    for (const [handler, method, path] of [
      [GET, 'GET', 'admin/users'],
      [PATCH, 'PATCH', 'admin/users/1/role'],
      [PATCH, 'PATCH', 'books/1'],
    ] as const) {
      const response = await call(handler, method, path);
      expect([response.status, await slug(response)]).toEqual([403, 'forbidden']);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards an admin request with the token, but without cookies', async () => {
    const token = await signToken();
    jar.set('bookshop_access', token);
    fetchMock.mockResolvedValue(
      Response.json({ items: [] }, { headers: { 'set-cookie': 'x=1', server: 'internal' } }),
    );

    const response = await call(GET, 'GET', 'admin/users?q=sara&page=2', {
      headers: { cookie: 'bookshop_refresh=secret', 'x-request-id': 'req-1' },
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    const headers = init?.headers as Headers;
    expect(url).toBe('http://localhost:8000/api/admin/users?q=sara&page=2');
    expect(headers.get('authorization')).toBe(`Bearer ${token}`);
    expect(headers.get('x-request-id')).toBe('req-1');
    expect(headers.get('cookie')).toBeNull();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(response.headers.get('server')).toBeNull();
  });

  it('refuses a write that another site sends', async () => {
    jar.set('bookshop_access', await signToken());
    const response = await call(PATCH, 'PATCH', 'admin/users/1/role', { headers: { 'sec-fetch-site': 'cross-site' } });
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not expose the auth endpoints, whose answers contain tokens', async () => {
    expect((await call(GET, 'GET', 'auth/refresh')).status).toBe(404);
    expect((await call(GET, 'GET', 'books/..%2Fmetrics')).status).toBe(404);
  });

  it('answers 503 problem+json when the service is down', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const response = await call(GET, 'GET', 'books');
    expect([response.status, await slug(response)]).toEqual([503, 'service-unavailable']);
  });
});

describe('/bff/auth', () => {
  const loginRequest = (headers: Record<string, string> = {}) =>
    new Request('http://localhost:3000/bff/auth/login', { method: 'POST', headers, body: '{}' });

  it('puts the tokens in cookies and returns only the user', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ accessToken: 'AAA', refreshToken: 'RRR', tokenType: 'Bearer', expiresIn: 900, user: { id: 'u1' } }),
    );
    const response = await login(loginRequest());
    expect(await response.json()).toEqual({ user: { id: 'u1' } });
    expect(jar.get('bookshop_access')).toBe('AAA');
    expect(jar.get('bookshop_refresh')).toBe('RRR');
  });

  it('registers and logs in with one request', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ accessToken: 'AAA', refreshToken: 'RRR', tokenType: 'Bearer', expiresIn: 900, user: { id: 'u2' } }, { status: 201 }),
    );
    const response = await register(new Request('http://localhost:3000/bff/auth/register', { method: 'POST', body: '{}' }));
    expect(fetchMock.mock.calls[0]![0]).toBe('http://localhost:8000/api/auth/register');
    expect([response.status, await response.json()]).toEqual([201, { user: { id: 'u2' } }]);
    expect(jar.get('bookshop_access')).toBe('AAA');
  });

  it('passes a login error on and sets no cookies', async () => {
    fetchMock.mockResolvedValue(Response.json({ type: 'x' }, { status: 429, headers: { 'retry-after': '42' } }));
    const response = await login(loginRequest());
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('42');
    expect(jar.size).toBe(0);
    expect((await login(loginRequest({ 'sec-fetch-site': 'cross-site' }))).status).toBe(403);
  });

  it('logs out even when User Service is down', async () => {
    jar.set('bookshop_access', await signToken());
    jar.set('bookshop_refresh', 'RRR');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const response = await logout(new Request('http://localhost:3000/bff/auth/logout', { method: 'POST' }));
    expect(response.status).toBe(204);
    expect(jar.get('bookshop_access')).toBe('');
    expect(jar.get('bookshop_refresh')).toBe('');
  });

  it('refreshes first when the access token is gone, so the session is really revoked', async () => {
    jar.set('bookshop_refresh', 'old-refresh-token');
    const accessToken = await signToken();
    fetchMock
      .mockResolvedValueOnce(Response.json({ accessToken, refreshToken: 'NEW', expiresIn: 900 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    await logout(new Request('http://localhost:3000/bff/auth/logout', { method: 'POST' }));
    expect(fetchMock.mock.calls[1]![0]).toBe('http://localhost:8000/api/auth/logout');
    expect(fetchMock.mock.calls[1]![1]?.body).toBe('{"refreshToken":"NEW"}');
  });
});

it('/health/ready fails when the public key is missing', () => {
  expect(ready().status).toBe(200);
  vi.stubEnv('JWT_PUBLIC_KEY_FILE', '/nowhere.pem');
  expect(ready().status).toBe(503);
  vi.unstubAllEnvs();
});

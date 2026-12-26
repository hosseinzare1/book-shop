import { generateKeyPair } from 'jose';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';
import { verifyAccessToken } from '@/server/auth/access-token';
import { signToken } from './tokens';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

let count = 0;
const newRefreshToken = () => `refresh-token-${(count += 1)}`; // results are cached per token

function request(path: string, cookies: Record<string, string> = {}, method = 'GET') {
  const cookie = Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join('; ');
  return new NextRequest(`http://localhost:3000${path}`, { method, headers: { cookie } });
}

function refreshReturns(accessToken: string) {
  fetchMock.mockImplementation(async () =>
    Response.json({ accessToken, refreshToken: 'next-refresh', tokenType: 'Bearer', expiresIn: 900 }),
  );
}

describe('verifyAccessToken', () => {
  it('accepts a good token', async () => {
    expect(await verifyAccessToken(await signToken())).toEqual({
      userId: 'user-1',
      email: 'sara@example.com',
      name: 'Sara Ahmadi',
      role: 'admin',
    });
  });

  it('rejects expired, almost expired, foreign and malformed tokens', async () => {
    const { privateKey } = await generateKeyPair('RS256');
    expect(await verifyAccessToken(await signToken({ expiresIn: -1 }))).toBeNull();
    expect(await verifyAccessToken(await signToken({ expiresIn: 10 }))).toBeNull();
    expect(await verifyAccessToken(await signToken({ audience: 'other' }))).toBeNull();
    expect(await verifyAccessToken(await signToken({ role: 'root' }))).toBeNull();
    expect(await verifyAccessToken(await signToken({ key: privateKey }))).toBeNull();
    expect(await verifyAccessToken('not-a-token')).toBeNull();
    expect(await verifyAccessToken(undefined)).toBeNull();
  });
});

describe('/admin/** guard', () => {
  it('sends a signed-out visitor to login and remembers the page', async () => {
    const response = await proxy(request('/admin/users?page=2'));
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('http://localhost:3000/login?next=%2Fadmin%2Fusers%3Fpage%3D2');
  });

  it('shows the forbidden page to a customer', async () => {
    const response = await proxy(request('/admin/users', { bookshop_access: await signToken({ role: 'customer' }) }));
    expect(response.status).toBe(403);
    expect(response.headers.get('x-middleware-rewrite')).toBe('http://localhost:3000/forbidden');
  });

  it('lets an admin in without calling User Service', async () => {
    const response = await proxy(request('/admin/users', { bookshop_access: await signToken() }));
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('/checkout guard', () => {
  it('sends a signed-out visitor to login and lets a customer in', async () => {
    const signedOut = await proxy(request('/checkout'));
    expect(signedOut.headers.get('location')).toBe('http://localhost:3000/login?next=%2Fcheckout');
    const customer = { bookshop_access: await signToken({ role: 'customer' }) };
    for (const path of ['/checkout', '/checkout/confirmation/1']) {
      expect((await proxy(request(path, customer))).headers.get('x-middleware-next')).toBe('1');
    }
    expect((await proxy(request('/books'))).headers.get('x-middleware-next')).toBe('1');
  });
});

describe('account pages guard', () => {
  it.each(['/orders', '/orders?page=2', '/orders/0193f8e0-3333-7ccc-8ddd-eeeeffff0003', '/profile', '/notifications'])(
    'sends a signed-out visitor from %s to login and back, and lets a customer in',
    async (path) => {
      const location = new URL((await proxy(request(path))).headers.get('location')!);
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('next')).toBe(path);
      const customer = { bookshop_access: await signToken({ role: 'customer' }) };
      expect((await proxy(request(path, customer))).headers.get('x-middleware-next')).toBe('1');
    },
  );

  it('does not match a page that only starts with the same letters', async () => {
    expect((await proxy(request('/orders-help'))).headers.get('x-middleware-next')).toBe('1');
  });
});

describe('silent refresh', () => {
  it('replaces an expired token in the browser and for the page behind the proxy', async () => {
    const fresh = await signToken();
    refreshReturns(fresh);
    const response = await proxy(
      request('/admin/users', { bookshop_access: await signToken({ expiresIn: -60 }), bookshop_refresh: newRefreshToken() }),
    );
    expect(response.headers.get('x-middleware-next')).toBe('1');
    const cookies = response.headers.getSetCookie().filter((c) => c.startsWith('bookshop_'));
    expect(cookies).toHaveLength(2);
    for (const cookie of cookies) expect(cookie).toMatch(/Path=\/;.*Secure; HttpOnly; SameSite=lax/i);
    expect(response.headers.get('x-middleware-request-cookie')).toContain(fresh);
  });

  it('refreshes once for many requests at the same moment', async () => {
    refreshReturns(await signToken());
    const cookies = { bookshop_refresh: newRefreshToken() };
    const responses = await Promise.all(Array.from({ length: 5 }, () => proxy(request('/bff/api/admin/users', cookies))));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const response of responses) expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('clears the cookies when the refresh token is no longer valid', async () => {
    fetchMock.mockImplementation(async () => Response.json({}, { status: 401 }));
    const response = await proxy(request('/admin/users', { bookshop_refresh: newRefreshToken() }));
    expect(response.headers.get('location')).toContain('/login');
    expect(response.headers.getSetCookie().filter((c) => c.includes('Max-Age=0'))).toHaveLength(2);
  });

  it('keeps the cookies and answers 503 while User Service is down, then tries again', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    const cookies = { bookshop_refresh: newRefreshToken() };

    const page = await proxy(request('/admin/users', cookies));
    expect(page.status).toBe(503);
    expect(page.headers.getSetCookie()).toEqual([]);

    const bff = await proxy(request('/bff/api/admin/users', cookies));
    expect(bff.status).toBe(503);
    expect(bff.headers.get('content-type')).toBe('application/problem+json');

    // Public data does not need the session.
    expect((await proxy(request('/bff/api/books', cookies))).headers.get('x-middleware-next')).toBe('1');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

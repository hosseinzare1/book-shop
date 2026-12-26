import { describe, expect, it } from 'vitest';
import { safeNext } from '@/features/auth/safe-next';
import { getRequestId, isCrossSiteWrite } from '@/server/bff/http';
import { findRoute } from '@/server/bff/routes';

describe('findRoute', () => {
  it.each([
    ['GET', 'books', 'product', 'public'],
    ['POST', 'books', 'product', 'admin'],
    ['PATCH', 'books/1/stock', 'product', 'admin'],
    ['GET', 'categories', 'product', 'public'],
    ['GET', 'users/me', 'user', 'user'],
    ['GET', 'admin/users', 'user', 'admin'],
    ['GET', 'admin/orders', 'order', 'admin'],
    ['POST', 'orders/1/cancel', 'order', 'user'],
    ['PUT', 'admin/simulation', 'payment', 'admin'],
    ['GET', 'orders', 'order', 'user'],
    ['POST', 'orders/1/pay', 'order', 'user'],
    ['PUT', 'users/me/password', 'user', 'user'],
    ['DELETE', 'users/me/addresses/1', 'user', 'user'],
    ['GET', 'notifications/me', 'notification', 'user'],
    ['GET', 'admin/notifications', 'notification', 'admin'],
    ['POST', 'admin/notifications/1/resend', 'notification', 'admin'],
  ])('%s /%s -> %s (%s)', (method, path, service, access) => {
    expect(findRoute(method, path.split('/'))).toEqual({ service, access });
  });

  it.each([
    ['POST', ['auth', 'login']],
    ['POST', ['auth', 'refresh']],
    ['GET', ['metrics']],
    ['GET', ['health', 'ready']],
    ['GET', ['admin']],
    ['GET', ['admin', 'other']],
    ['POST', ['categories']],
    ['GET', ['notifications']],
    ['POST', ['notifications', 'me']],
    ['GET', ['books', '..', 'auth', 'login']],
    ['GET', ['books', '../admin/users']],
    ['GET', ['books', '..\\metrics']],
    ['GET', ['books', '']],
  ])('blocks %s %j', (method, segments) => expect(findRoute(method, segments)).toBeNull());
});

describe('isCrossSiteWrite', () => {
  const request = (method: string, headers: Record<string, string>) =>
    new Request('http://localhost:3000/bff/api/orders', { method, headers });

  it.each([
    ['POST', { 'sec-fetch-site': 'same-origin' }, false],
    ['POST', { 'sec-fetch-site': 'cross-site' }, true],
    ['POST', { 'sec-fetch-site': 'same-site' }, true], // another app on localhost
    ['GET', { 'sec-fetch-site': 'cross-site' }, false],
    ['POST', { origin: 'http://localhost:3000', host: 'localhost:3000' }, false],
    ['POST', { origin: 'http://localhost:4000', host: 'localhost:3000' }, true],
    ['POST', { origin: 'null', host: 'localhost:3000' }, true],
    ['POST', {}, false],
  ])('%s %j -> %s', (method, headers, expected) => {
    expect(isCrossSiteWrite(request(method, headers as Record<string, string>))).toBe(expected);
  });
});

it('keeps a sensible X-Request-ID and replaces a bad one', () => {
  expect(getRequestId(new Headers({ 'x-request-id': 'abc-123' }))).toBe('abc-123');
  expect(getRequestId(new Headers({ 'x-request-id': 'a b' }))).toMatch(/^[0-9a-f-]{36}$/);
  expect(getRequestId(new Headers())).toMatch(/^[0-9a-f-]{36}$/);
});

describe('safeNext', () => {
  it('accepts paths of this site', () => {
    expect(safeNext('/admin/users?page=2')).toBe('/admin/users?page=2');
  });
  it.each([undefined, '', 'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)'])(
    'rejects %j',
    (next) => expect(safeNext(next)).toBeNull(),
  );
});

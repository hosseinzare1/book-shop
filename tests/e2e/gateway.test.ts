/** The rules Kong applies before a request reaches a service (deploy/compose/kong.yml). */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { GATEWAY, assertProblem, call, expectStatus, login, newCustomer } from './shop.ts';

const LOGIN_LIMIT = 20; // per minute and customer address, in kong.yml
// User Service allows 5 per minute, address and email, and each copy counts on its own.
const EMAIL_LIMIT_TRIES = 5 * Number(process.env.USER_SERVICE_COPIES ?? 1) + 1;
const INTERNAL = process.env.INTERNAL_GATEWAY_URL; // only reachable inside the Docker network

test('protected routes need a valid token', async () => {
  for (const path of ['/api/users/me', '/api/orders', '/api/payments', '/api/notifications/me', '/api/admin/users', '/api/admin/simulation']) {
    assertProblem(await call(path), 401, 'unauthorized');
  }
  assertProblem(await call('/api/books', { method: 'POST', body: {} }), 401, 'unauthorized');
  assertProblem(await call('/api/orders', { token: 'not.a.token' }), 401, 'unauthorized');

  // A real token with changed content: the signature no longer matches.
  const { body } = await expectStatus(201, '/api/auth/register', { method: 'POST', body: newCustomer() });
  const [header, payload, signature] = body.accessToken.split('.');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  const forged = Buffer.from(JSON.stringify({ ...claims, role: 'admin' })).toString('base64url');
  assertProblem(await call('/api/admin/users', { token: [header, forged, signature].join('.') }), 401, 'unauthorized');
  assertProblem(await call(`/api/orders?jwt=${body.accessToken}`), 401, 'unauthorized');

  // The untouched token passes Kong. The service then checks the role.
  assertProblem(await call('/api/admin/users', { token: body.accessToken }), 403, 'forbidden');
});

test('an admin can use the admin API', async () => {
  const reply = await login(process.env.ADMIN_EMAIL!, process.env.ADMIN_PASSWORD!);
  assert.equal(reply.status, 200);
  await expectStatus(200, '/api/admin/users?limit=1', { token: reply.body.accessToken });
});

test('health, metrics and unknown API paths are not routed', async () => {
  for (const path of ['/health/ready', '/metrics', '/api/health/ready', '/api/metrics', '/api/nothing', '/api/books/../metrics', '/api/books/%2e%2e/metrics']) {
    assertProblem(await call(path), 404, 'not-found');
  }
});

test('every answer has a request ID', async () => {
  const id = randomUUID();
  const given = await call('/api/categories', { headers: { 'x-request-id': id } });
  assert.equal(given.headers.get('x-request-id'), id);
  assert.match((await call('/api/categories')).headers.get('x-request-id')!, /^[0-9a-f-]{36}$/);
  const strange = await call('/api/categories', { headers: { 'x-request-id': '"><script>' } });
  assert.match(strange.headers.get('x-request-id')!, /^[0-9a-f-]{36}$/);
});

test('bodies over 100 KB are refused', async () => {
  const reply = await call('/api/auth/register', { method: 'POST', body: { fullName: 'x'.repeat(110 * 1024) } });
  assert.equal(reply.status, 413);
  assert.equal(reply.headers.get('content-type'), 'application/problem+json');
});

test('CORS allows pages on localhost only', async () => {
  const preflight = (origin: string) =>
    call('/api/orders', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
  assert.equal((await preflight('http://localhost:8081')).headers.get('access-control-allow-origin'), 'http://localhost:8081');
  assert.notEqual((await preflight('https://evil.example')).headers.get('access-control-allow-origin'), 'https://evil.example');
});

test('the website answers on the same address', async () => {
  const { body } = await expectStatus(200, '/login');
  assert.match(body, /<html lang="fa" dir="rtl"/);
  const guarded = await call('/admin/users');
  const location = new URL(guarded.headers.get('location')!, GATEWAY);
  assert.equal(location.origin + location.pathname, `${GATEWAY}/login`);
});

const tryLogin = (base: string | undefined, address: string) =>
  call('/api/auth/login', {
    base,
    method: 'POST',
    headers: { 'x-forwarded-for': address },
    body: { email: `${randomUUID()}@example.com`, password: 'wrong-password' },
  });

/** Kong counts per clock minute, so a run that crosses into the next minute needs a few more tries. */
async function useUpLimit(send: (i: number) => ReturnType<typeof call>): Promise<Awaited<ReturnType<typeof call>>> {
  for (let i = 0; i < LOGIN_LIMIT * 2 + 1; i++) {
    const reply = await send(i);
    if (reply.status === 429) return reply;
    assert.equal(reply.status, 401);
  }
  throw new Error('the login limit was never reached');
}

test('behind the website, the login limit counts per customer', { skip: !INTERNAL }, async () => {
  const limited = await useUpLimit(() => tryLogin(INTERNAL, '203.0.113.7'));
  assertProblem(limited, 429, 'rate-limited');
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal((await tryLogin(INTERNAL, '203.0.113.8')).status, 401, 'another customer can still try');
});

test('User Service sees the real address too: its limit per email cannot be avoided', async () => {
  const email = `${randomUUID()}@example.com`;
  let reply;
  for (let i = 0; i < EMAIL_LIMIT_TRIES && reply?.status !== 429; i++) {
    reply = await call('/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': `192.0.2.${i}` },
      body: { email, password: 'wrong-password' },
    });
  }
  assertProblem(reply!, 429, 'rate-limited');
});

// Last, because it uses up this minute's logins for the test runner itself.
test('an invented X-Forwarded-For does not avoid the login limit', async () => {
  assertProblem(await useUpLimit((i) => tryLogin(GATEWAY, `198.51.100.${i}`)), 429, 'rate-limited');
});

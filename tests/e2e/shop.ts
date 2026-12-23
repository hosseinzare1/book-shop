/** Small helpers for the end-to-end tests. Everything goes through the gateway, as a client would. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8000';
const MAILPIT = process.env.MAILPIT_URL ?? 'http://localhost:8025';

type Options = { method?: string; token?: string; body?: unknown; headers?: Record<string, string>; base?: string };
// The tests read many different answers, so the body stays untyped.
export type Reply = { status: number; headers: Headers; body: any };

export async function call(path: string, { method = 'GET', token, body, headers = {}, base = GATEWAY }: Options = {}): Promise<Reply> {
  const response = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  const isJson = response.headers.get('content-type')?.includes('json') ?? false;
  return { status: response.status, headers: response.headers, body: isJson ? JSON.parse(text) : text };
}

/** Same as call(), but fails the test when the status is different. */
export async function expectStatus(status: number, path: string, options?: Options): Promise<Reply> {
  const reply = await call(path, options);
  assert.equal(reply.status, status, `${options?.method ?? 'GET'} ${path}: ${JSON.stringify(reply.body)}`);
  return reply;
}

export function assertProblem(reply: Reply, status: number, slug: string): void {
  assert.equal(reply.status, status);
  assert.match(reply.headers.get('content-type')!, /^application\/problem\+json/);
  assert.equal(String(reply.body.type).split('/').pop(), slug);
  assert.equal(reply.body.status, status);
  assert.equal(reply.body.requestId, reply.headers.get('x-request-id'));
}

/** Logs in. An earlier test run may have used up the login limit of this minute: then wait once. */
export async function login(email: string, password: string): Promise<Reply> {
  const send = () => call('/api/auth/login', { method: 'POST', body: { email, password } });
  const first = await send();
  if (first.status !== 429) return first;
  await sleep((Number(first.headers.get('retry-after')) + 1) * 1000);
  return send();
}

export const newCustomer = () => ({ email: `${randomUUID()}@example.com`, password: randomUUID(), fullName: 'E2E Customer' });

/** Repeats `check` until it returns a value. */
export async function waitFor<T>(what: string, check: () => Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value !== undefined) return value;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Waits until Mailpit has an email with this subject for this customer. */
export function email(to: string, subject: string): Promise<string> {
  return waitFor(`the email "${subject}"`, async () => {
    const { body } = await call(`/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`, { base: MAILPIT });
    return (body.messages as { Subject: string }[]).find((m) => m.Subject === subject)?.Subject;
  });
}

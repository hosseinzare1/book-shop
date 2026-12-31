import { beforeEach, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE } from '@/server/auth/cookies';
import { requireAdmin } from '@/server/auth/session';
import { signToken } from './tokens';

let token: string | undefined;

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (name === ACCESS_COOKIE && token ? { value: token } : undefined) }),
}));
// Next.js stops rendering by throwing.
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));

beforeEach(() => {
  token = undefined;
});

it('lets an admin in', async () => {
  token = await signToken({ role: 'admin' });
  expect(await requireAdmin()).toMatchObject({ userId: 'user-1', role: 'admin' });
});

it('sends a customer to the forbidden page', async () => {
  token = await signToken({ role: 'customer' });
  await expect(requireAdmin()).rejects.toThrow('redirect /forbidden');
});

it('sends a visitor and an expired session to the login page', async () => {
  await expect(requireAdmin()).rejects.toThrow('redirect /login');
  token = await signToken({ expiresIn: -60 });
  await expect(requireAdmin()).rejects.toThrow('redirect /login');
});

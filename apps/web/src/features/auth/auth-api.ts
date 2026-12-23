import type { User } from '@/lib/api/types';
import { ApiError } from '@/lib/problem';
import { toApiError } from '@/lib/problem/problem';

async function post(path: string, body?: unknown): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('network-error', 0);
  }
  if (!response.ok) throw toApiError(await response.json().catch(() => undefined), response.status);
  return response;
}

/** The server puts the tokens in httpOnly cookies. The browser only gets the user. */
export async function login(input: { email: string; password: string }): Promise<User> {
  const { user } = (await (await post('/bff/auth/login', input)).json()) as { user: User };
  return user;
}

/** Creates a customer account and logs in. */
export async function register(input: { fullName: string; email: string; password: string }): Promise<User> {
  const { user } = (await (await post('/bff/auth/register', input)).json()) as { user: User };
  return user;
}

export async function logout(): Promise<void> {
  await post('/bff/auth/logout');
}

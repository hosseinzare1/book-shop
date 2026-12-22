import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { LoginForm } from '@/features/auth/login-form';
import { fieldErrorMessages, problemMessages } from '@/messages/fa/errors';

const assign = vi.fn();
const problem = (slug: string, status: number, errors?: object[]) =>
  Response.json({ type: `https://bookshop.example/problems/${slug}`, title: 'English', status, errors }, { status });
let answer: () => Response;

beforeEach(() => {
  assign.mockReset();
  vi.stubGlobal('location', { pathname: '/login', search: '', assign });
  vi.stubGlobal('fetch', vi.fn(async () => answer()));
});
afterEach(() => vi.unstubAllGlobals());

async function submit(next: string | null = null) {
  render(<LoginForm next={next} />, { wrapper: Providers });
  await userEvent.type(screen.getByLabelText('ایمیل'), 'sara@example.com');
  await userEvent.type(screen.getByLabelText('رمز عبور'), 'some-password');
  await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
}

it('checks the fields before calling the server', async () => {
  render(<LoginForm next={null} />, { wrapper: Providers });
  await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
  expect(await screen.findAllByText(fieldErrorMessages.required!)).toHaveLength(2);
  expect(fetch).not.toHaveBeenCalled();
});

it('shows a wrong password as a message and stays on the page', async () => {
  answer = () => problem('invalid-credentials', 401);
  await submit();
  expect(await screen.findByText(problemMessages['invalid-credentials']!)).toBeInTheDocument();
  expect(assign).not.toHaveBeenCalled();
});

it('shows field errors of the API next to the field', async () => {
  answer = () => problem('validation-error', 422, [{ field: 'email', code: 'invalid_format', message: 'English' }]);
  await submit();
  expect(await screen.findByText(fieldErrorMessages.invalid_format!)).toBeInTheDocument();
});

it.each([
  ['admin', null, '/admin'],
  ['customer', null, '/'],
  ['admin', '/admin/orders', '/admin/orders'],
])('opens the right page for %s (next=%s)', async (role, next, expected) => {
  answer = () => Response.json({ user: { role } });
  await submit(next);
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith(expected));
});

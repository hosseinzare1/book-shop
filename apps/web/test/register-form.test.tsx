import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { RegisterForm } from '@/features/auth/register-form';
import { fa } from '@/messages/fa';
import { fieldErrorMessages, problemMessages } from '@/messages/fa/errors';
import { problem } from './shop-data';

const assign = vi.fn();
const fetchMock = vi.fn();
beforeEach(() => {
  assign.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('location', { pathname: '/register', search: '', assign });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function submit(password: string) {
  render(<RegisterForm next="/checkout" />, { wrapper: Providers });
  await userEvent.type(screen.getByLabelText(fa.register.fullName), 'Sara Ahmadi');
  await userEvent.type(screen.getByLabelText(fa.login.email), 'sara@example.com');
  await userEvent.type(screen.getByLabelText(fa.login.password), password);
  await userEvent.click(screen.getByRole('button', { name: fa.register.submit }));
}

it('creates the account and returns to the page the customer came from', async () => {
  fetchMock.mockResolvedValue(Response.json({ user: { role: 'customer' } }, { status: 201 }));
  await submit('long-enough');
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/checkout'));
  expect(fetchMock.mock.calls[0]![0]).toBe('/bff/auth/register');
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
    fullName: 'Sara Ahmadi', email: 'sara@example.com', password: 'long-enough',
  });
});

it('refuses a short password before calling the server', async () => {
  await submit('short');
  expect(await screen.findByText(fieldErrorMessages.too_short!)).toBeInTheDocument();
  expect(fetchMock).not.toHaveBeenCalled();
});

it('shows a taken email next to the field', async () => {
  fetchMock.mockResolvedValue(problem('email-taken', 409));
  await submit('long-enough');
  expect(await screen.findByText(problemMessages['email-taken']!)).toBeInTheDocument();
  expect(assign).not.toHaveBeenCalled();
});

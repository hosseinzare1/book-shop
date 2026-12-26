import { focusManager } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { MyNotificationsList } from '@/features/notifications/my-notifications-list';
import { Profile } from '@/features/profile/profile';
import type { Address } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { fieldErrorMessages } from '@/messages/fa/errors';
import { address, problem } from './shop-data';

vi.mock('next/navigation', () => ({
  usePathname: () => '/notifications',
  useSearchParams: () => new URLSearchParams(),
}));

const t = fa.account.profile;
const a = fa.account.addresses;
const user = { id: 'user-1', email: 'sara@example.com', fullName: 'Sara Ahmadi', phone: '+989121234567', role: 'customer' };
let addresses: Address[];
let sent: { call: string; body?: unknown }[];
let answer: (call: string) => Response;

beforeEach(() => {
  addresses = [address('home', { isDefault: true }), address('work', { city: 'مرودشت' })];
  sent = [];
  answer = () => new Response(null, { status: 204 });
  // The login uses fetch(path, init), the API client fetch(request).
  vi.stubGlobal('fetch', async (input: Request | string, init?: RequestInit) => {
    const request = new Request(input, init);
    const path = new URL(request.url).pathname.replace('/bff/api', '');
    if (request.method === 'GET') return Response.json(path === '/users/me' ? user : { items: addresses });
    const text = await request.text();
    const call = `${request.method} ${path}`;
    sent.push({ call, ...(text && { body: JSON.parse(text) as unknown }) });
    return answer(call);
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = () => render(<Profile />, { wrapper: Providers });
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));

it('saves the name and removes an emptied phone', async () => {
  answer = () => Response.json({ ...user, fullName: 'Sara A', phone: null });
  open();
  const name = await screen.findByLabelText(t.fullName);
  await userEvent.clear(name);
  await userEvent.type(name, 'Sara A');
  await userEvent.clear(screen.getByLabelText(t.phone));
  await click(fa.common.actions.save);
  expect(await screen.findByText(t.saved)).toBeInTheDocument();
  expect(sent).toEqual([{ call: 'PATCH /users/me', body: { fullName: 'Sara A', phone: null } }]);
});

it('refuses a wrong phone in Persian without calling the server', async () => {
  open();
  const phone = await screen.findByLabelText(t.phone);
  await userEvent.clear(phone);
  await userEvent.type(phone, '02112345678');
  await click(fa.common.actions.save);
  expect(await screen.findByText(fieldErrorMessages.invalid_format!)).toBeInTheDocument();
  expect(sent).toEqual([]);
});

it('changes the password and logs in again, because the API ends every session', async () => {
  answer = (call) => (call.startsWith('POST') ? Response.json({ user }) : new Response(null, { status: 204 }));
  open();
  await userEvent.type(await screen.findByLabelText(t.currentPassword), 'old-password');
  await userEvent.type(screen.getByLabelText(t.newPassword), 'new-password');
  await click(t.password);
  expect(await screen.findByText(t.passwordChanged)).toBeInTheDocument();
  expect(sent).toEqual([
    { call: 'PUT /users/me/password', body: { currentPassword: 'old-password', newPassword: 'new-password' } },
    { call: 'POST /bff/auth/login', body: { email: user.email, password: 'new-password' } },
  ]);
  expect(screen.getByLabelText(t.newPassword)).toHaveValue('');
});

it('ends the old session when the new login fails, so the login page really opens', async () => {
  const assign = vi.fn();
  vi.stubGlobal('location', { ...window.location, href: window.location.href, assign });
  answer = (call) => (call.endsWith('/login') ? problem('rate-limited', 429) : new Response(null, { status: 204 }));
  open();
  await userEvent.type(await screen.findByLabelText(t.currentPassword), 'old-password');
  await userEvent.type(screen.getByLabelText(t.newPassword), 'new-password');
  await click(t.password);
  await waitFor(() => expect(assign).toHaveBeenCalledWith('/login?next=/profile'));
  expect(sent.map(({ call }) => call)).toEqual([
    'PUT /users/me/password',
    'POST /bff/auth/login',
    'POST /bff/auth/logout',
  ]);
});

it('keeps typed text when a reload in the background fails', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    open();
    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).type(
      await screen.findByLabelText(t.newPassword),
      'typed-text',
    );
    const reload = vi.fn(async () => problem('service-unavailable', 503));
    vi.stubGlobal('fetch', reload);
    await vi.advanceTimersByTimeAsync(11_000); // older than staleTime
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.advanceTimersByTimeAsync(5_000); // with the one retry
    expect(reload.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText(t.newPassword)).toHaveValue('typed-text');
  } finally {
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  }
});

it('shows a wrong current password next to its field and does not log in', async () => {
  answer = () => problem('validation-error', 422, { errors: [{ field: 'currentPassword', code: 'incorrect', message: 'English' }] });
  open();
  await userEvent.type(await screen.findByLabelText(t.currentPassword), 'wrong');
  await userEvent.type(screen.getByLabelText(t.newPassword), 'new-password');
  await click(t.password);
  expect(await screen.findByText(fieldErrorMessages.incorrect!)).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});

it('adds, edits, deletes and picks the default address', async () => {
  answer = (call) => (call.startsWith('DELETE') ? new Response(null, { status: 204 }) : Response.json(address('x')));
  open();
  const rows = () => screen.getAllByRole('listitem');
  await screen.findByText(a.isDefault);
  expect(within(rows()[0]!).queryByRole('button', { name: a.makeDefault })).toBeNull();

  await userEvent.click(within(rows()[1]!).getByRole('button', { name: a.makeDefault }));
  await screen.findByText(a.saved);

  await userEvent.click(within(rows()[0]!).getByRole('button', { name: a.edit }));
  const city = within(screen.getByRole('dialog')).getByLabelText(fa.shop.checkout.city);
  expect(city).toHaveValue('شیراز');
  await userEvent.clear(city);
  await userEvent.type(city, 'کازرون');
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: fa.common.actions.save }));
  await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  await userEvent.click(within(rows()[1]!).getByRole('button', { name: a.delete }));
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: a.delete }));
  await screen.findByText(a.deleted);

  expect(sent.map(({ call }) => call)).toEqual([
    'PATCH /users/me/addresses/work',
    'PATCH /users/me/addresses/home',
    'DELETE /users/me/addresses/work',
  ]);
  expect(sent[0]!.body).toEqual({ isDefault: true });
  expect(sent[1]!.body).toMatchObject({ city: 'کازرون', line2: null });
});

it('does not offer an 11th address', async () => {
  addresses = Array.from({ length: 10 }, (_, i) => address(String(i)));
  open();
  expect(await screen.findByText(a.full)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: a.add })).toBeDisabled();
});

it('lists my messages with a link to the order', async () => {
  const message = { eventType: 'order.confirmed', orderId: '01a2b0fa-b31b', channel: 'email', status: 'SENT', sentAt: null, createdAt: '2026-12-22T10:00:00.000Z' };
  vi.stubGlobal('fetch', async () =>
    Response.json({
      items: [{ id: '1', ...message }, { id: '2', ...message, eventType: 'user.registered', orderId: null, status: 'FAILED', error: 'SMTP down' }],
      page: 1,
      limit: 10,
      total: 2,
    }),
  );
  render(<MyNotificationsList />, { wrapper: Providers });
  expect(await screen.findByRole('link')).toHaveAttribute('href', '/orders/01a2b0fa-b31b');
  expect(screen.getByText(fa.notifications.events['user.registered'])).toBeInTheDocument();
  expect(screen.getByText(fa.statuses.notification.FAILED.label)).toBeInTheDocument();
  expect(screen.queryByText('SMTP down')).toBeNull();
});

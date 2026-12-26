import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { NotificationsList } from '@/features/admin-notifications/notifications-list';
import type { Notification } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { problemMessages } from '@/messages/fa/errors';
import { problem } from './shop-data';

vi.mock('next/navigation', () => import('./router-mock'));

const t = fa.adminNotifications;
const labels = fa.statuses.notification;

const notification = (id: string, status: Notification['status'], extra: Partial<Notification> = {}): Notification => ({
  id,
  eventId: `event-${id}`,
  eventType: 'order.confirmed',
  userId: 'user-1',
  orderId: '01a2b0fa-b31b-7cd1-9ee4-c6a1f7075fab',
  channel: 'email',
  recipient: `${id}@example.com`,
  template: 'order-confirmed',
  subject: 'سفارش شما ثبت شد',
  status,
  attempts: status === 'FAILED' ? 5 : 1,
  error: status === 'FAILED' ? 'SMTP connection timeout' : null,
  sentAt: null,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
  ...extra,
});

let items: Notification[];
let requests: Request[];
let resendAnswer: () => Response;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  requests = [];
  items = [notification('sent', 'SENT'), notification('failed', 'FAILED')];
  resendAnswer = () => {
    items = [notification('sent', 'SENT'), notification('failed', 'RETRYING')];
    return Response.json(items[1], { status: 202 });
  };
  window.history.replaceState(null, '', '/admin/notifications');
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    if (request.method === 'POST') return resendAnswer();
    return Response.json({ items, page: 1, limit: 20, total: 45 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
const open = () => render(<NotificationsList />, { wrapper: Providers });
const row = async (id: string) => within((await screen.findByText(`${id}@example.com`)).closest('tr')!);
const reads = () => requests.filter(({ method }) => method === 'GET').length;
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

it('offers a resend only for a failed notification, and shows the cause', async () => {
  open();
  expect((await row('sent')).queryByRole('button')).toBeNull();
  const failed = await row('failed');
  expect(failed.getByRole('button', { name: t.resend })).toBeEnabled();
  expect(failed.getByText('SMTP connection timeout')).toBeInTheDocument();
  expect(failed.getByRole('link')).toHaveAttribute('href', '/admin/orders/01a2b0fa-b31b-7cd1-9ee4-c6a1f7075fab');
});

it('resends, then reloads by itself until the result is there, and then stops', async () => {
  open();
  await user.click((await row('failed')).getByRole('button', { name: t.resend }));
  await waitFor(async () => expect((await row('failed')).getByText(labels.RETRYING.label)).toBeInTheDocument());
  expect(new URL(requests[1]!.url).pathname).toBe('/bff/api/admin/notifications/failed/resend');

  items = [notification('sent', 'SENT'), notification('failed', 'SENT')];
  await later(3_100);
  await waitFor(async () => expect((await row('failed')).getByText(labels.SENT.label)).toBeInTheDocument());

  await later(40_000);
  const before = reads();
  await later(20_000);
  expect(reads()).toBe(before);
});

it('keeps looking for a while when the filter hides the notification', async () => {
  window.history.replaceState(null, '', '/admin/notifications?status=FAILED');
  items = [notification('failed', 'FAILED')];
  resendAnswer = () => {
    items = [];
    return Response.json(notification('failed', 'RETRYING'), { status: 202 });
  };
  open();
  await user.click((await row('failed')).getByRole('button', { name: t.resend }));
  expect(await screen.findByText(t.empty)).toBeInTheDocument();

  items = [notification('failed', 'FAILED', { attempts: 6 })]; // it failed again
  await later(3_100);
  expect((await row('failed')).getByText('۶')).toBeInTheDocument();
});

it('does not reload by itself when nothing is being sent', async () => {
  open();
  await row('sent');
  await later(20_000);
  expect(reads()).toBe(1);
});

it('explains a refused resend and loads the list again', async () => {
  resendAnswer = () => problem('notification-not-resendable', 409);
  open();
  await user.click((await row('failed')).getByRole('button', { name: t.resend }));
  expect(await screen.findByText(problemMessages['notification-not-resendable']!)).toBeInTheDocument();
  await waitFor(() => expect(reads()).toBe(2));
});

it('keeps the filters in the URL and sends them with the names of the API', async () => {
  window.history.replaceState(null, '', '/admin/notifications?page=2&channel=sms&event=order.shipped');
  open();
  await row('sent');
  await user.click(screen.getByRole('combobox', { name: t.filterStatus }));
  await user.click(screen.getByRole('option', { name: labels.FAILED.label }));
  expect(window.location.search).toBe('?channel=sms&event=order.shipped&status=FAILED');
  await waitFor(() =>
    expect(Object.fromEntries(new URL(requests.at(-1)!.url).searchParams)).toEqual({
      status: 'FAILED',
      channel: 'sms',
      eventType: 'order.shipped',
      page: '1',
      limit: '20',
    }),
  );
});

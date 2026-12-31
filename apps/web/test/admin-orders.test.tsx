import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { OrdersList } from '@/features/admin-orders/orders-list';
import type { OrderSummary } from '@/lib/api/types';

vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  const listeners = new Set<() => void>();
  const pushState = window.history.pushState.bind(window.history);
  window.history.pushState = (...args) => {
    pushState(...args);
    listeners.forEach((listener) => listener());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    usePathname: () => window.location.pathname,
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
    useRouter: () => ({ push: vi.fn() }),
  };
});

const order = (id: string, status: OrderSummary['status']): OrderSummary => ({
  id,
  userId: 'user-1',
  customerEmail: `${id}@example.com`,
  status,
  total: { amountMinor: 4500000, currency: 'IRR' },
  itemCount: 2,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
});

const requests: Request[] = [];

beforeEach(() => {
  requests.length = 0;
  window.history.replaceState(null, '', '/admin/orders?page=2');
  vi.stubGlobal('fetch', async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/stats')) return Response.json({ byStatus: [{ status: 'PAYMENT_FAILED', count: 7 }] });
    requests.push(request);
    const status = url.searchParams.get('status');
    const items = status === 'PAYMENT_FAILED' ? [order('fail-1', 'PAYMENT_FAILED')] : [order('ok-1', 'CONFIRMED')];
    return Response.json({ items, page: Number(url.searchParams.get('page') ?? 1), limit: 20, total: 45 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const lastUrl = () => new URL(requests.at(-1)!.url);

it('loads the page from the URL, and a status filter goes back to page 1', async () => {
  render(<OrdersList />, { wrapper: Providers });
  expect(await screen.findByText('ok-1@example.com')).toBeInTheDocument();
  expect(lastUrl().pathname + lastUrl().search).toBe('/bff/api/admin/orders?page=2&limit=20');

  await userEvent.click(await screen.findByRole('button', { name: 'پرداخت ناموفق ۷' }));
  await waitFor(() => expect(window.location.search).toBe('?status=PAYMENT_FAILED'));
  await waitFor(() => expect(lastUrl().search).toBe('?status=PAYMENT_FAILED&page=1&limit=20'));
  expect(await screen.findByText('fail-1@example.com')).toBeInTheDocument();
});

it('searches by email or order number', async () => {
  render(<OrdersList />, { wrapper: Providers });
  await userEvent.type(await screen.findByRole('searchbox'), 'sara@');
  await waitFor(() => expect(lastUrl().search).toBe('?q=sara%40&page=1&limit=20'));
});

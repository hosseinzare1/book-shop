import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { OrderDetail } from '@/features/admin-orders/order-detail';
import { fullOrder as order } from './shop-data';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const requests: Request[] = [];
let current = order('CONFIRMED');

beforeEach(() => {
  requests.length = 0;
  current = order('CONFIRMED');
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    if (request.method === 'PATCH') {
      current = { ...current, status: 'SHIPPED', statusHistory: [...current.statusHistory, { fromStatus: 'CONFIRMED', toStatus: 'SHIPPED', reason: null, at: '2026-12-22T11:00:00.000Z' }] };
      return Response.json(current);
    }
    return Response.json(current);
  });
});
afterEach(() => vi.unstubAllGlobals());

it('shows only valid actions and ships a confirmed order after confirmation', async () => {
  render(<OrderDetail orderId={current.id} />, { wrapper: Providers });
  expect(await screen.findByText('Dune')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'ارسال شد' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'لغو سفارش' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'تحویل شد' })).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'ارسال شد' }));
  expect(requests.filter((request) => request.method === 'PATCH')).toHaveLength(0);
  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'ارسال شد' }));
  await waitFor(() => expect(requests.some((request) => request.method === 'PATCH')).toBe(true));
  expect(await screen.findByText('وضعیت سفارش تغییر کرد.')).toBeInTheDocument();
  expect(await screen.findByRole('button', { name: 'تحویل شد' })).toBeInTheDocument();
});

it('hides every action for a delivered order', async () => {
  current = order('DELIVERED');
  render(<OrderDetail orderId={current.id} />, { wrapper: Providers });
  expect(await screen.findByText('Dune')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'ارسال شد' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'تحویل شد' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'لغو سفارش' })).toBeNull();
});

it('shows the reason codes of the services in Persian and other reasons as they are', async () => {
  const at = '2026-12-22T11:00:00.000Z';
  current = {
    ...order('CANCELLED'),
    statusHistory: [
      { fromStatus: 'STOCK_RESERVED', toStatus: 'PAYMENT_FAILED', reason: 'card_declined', at },
      { fromStatus: 'PAYMENT_FAILED', toStatus: 'CANCELLED', reason: 'Asked by phone', at },
    ],
  };
  render(<OrderDetail orderId={current.id} />, { wrapper: Providers });
  expect(await screen.findByText('بانک، پرداخت با این کارت را نپذیرفت.')).toBeInTheDocument();
  expect(screen.queryByText(/card_declined/)).toBeNull();
  expect(screen.getByText('Asked by phone')).toBeInTheDocument();
});

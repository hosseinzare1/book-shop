import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { AccountNav } from '@/components/shop/account-nav';
import { MyOrder } from '@/features/account-orders/my-order';
import { MyOrdersList } from '@/features/account-orders/my-orders-list';
import type { Order } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { problemMessages } from '@/messages/fa/errors';
import { fullOrder, problem } from './shop-data';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/orders',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const t = fa.account.order;
const cards = fa.shop.checkout.cards;
let current: Order;
/** Answers to POST. Each one may change `current` first, as the real service does. */
let answers: (() => Response)[];
let sent: { path: string; body: unknown }[];

const path = (request: Request) => new URL(request.url).pathname.replace('/bff/api', '');
const failedOrder = (): Order => ({
  ...fullOrder('PAYMENT_FAILED'),
  payment: { paymentId: 'pay-1', status: 'DECLINED', failureCode: 'card_declined', attempts: 1 },
});
const becomes = (order: Order) => {
  current = order;
  return Response.json(order);
};

beforeEach(() => {
  sent = [];
  answers = [];
  current = failedOrder();
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.method === 'GET') return Response.json(current);
    sent.push({ path: path(request), body: await request.json() });
    return answers.shift()!();
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = () => render(<MyOrder orderId={current.id} userId="user-1" />, { wrapper: Providers });
const payButton = () => screen.findByRole('button', { name: new RegExp(t.payAgain) });

describe('pay again', () => {
  it('pays the same order with the chosen card and never creates a new one', async () => {
    answers = [() => becomes(fullOrder('CONFIRMED'))];
    open();
    await userEvent.click(await screen.findByRole('radio', { name: new RegExp(cards.success) }));
    await userEvent.click(await payButton());
    expect(await screen.findByText(t.paid)).toBeInTheDocument();
    expect(sent).toEqual([
      { path: `/orders/${current.id}/pay`, body: { payment: { method: 'card', cardNumber: '4242424242424242' } } },
    ]);
    expect(screen.queryByRole('button', { name: new RegExp(t.payAgain) })).toBeNull();
  });

  it('shows why it failed and can be tried again', async () => {
    answers = [() => problem('payment-declined', 402, { orderId: current.id })];
    open();
    await userEvent.click(await screen.findByRole('radio', { name: new RegExp(cards.declined) }));
    await userEvent.click(await payButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(problemMessages['payment-declined']!);
    expect(await payButton()).toBeEnabled();
  });

  it('says so when the book is sold out meanwhile, and removes the form', async () => {
    answers = [
      () => {
        current = fullOrder('REJECTED');
        return problem('out-of-stock', 409, { orderId: current.id });
      },
    ];
    open();
    await userEvent.click(await payButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(problemMessages['out-of-stock']!);
    expect(screen.queryByRole('button', { name: new RegExp(t.payAgain) })).toBeNull();
  });

  it('finds out that an earlier payment had worked', async () => {
    answers = [
      () => {
        current = fullOrder('CONFIRMED');
        return problem('invalid-status-transition', 409, { orderId: current.id });
      },
    ];
    open();
    await userEvent.click(await payButton());
    // The form is gone and the paid order can be cancelled: the page shows the new status, not an error.
    await vi.waitFor(() => expect(screen.queryByRole('radio')).toBeNull());
    expect(screen.getByRole('button', { name: t.cancel })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('cancel', () => {
  it('asks first, then shows the cancellation in the timeline', async () => {
    current = fullOrder('CONFIRMED');
    answers = [
      () =>
        becomes({
          ...fullOrder('CANCELLED'),
          statusHistory: [
            { fromStatus: 'CONFIRMED', toStatus: 'CANCELLED', reason: 'cancelled_by_customer', at: '2026-12-22T11:00:00.000Z' },
          ],
        }),
    ];
    open();
    await userEvent.click(await screen.findByRole('button', { name: t.cancel }));
    const dialog = within(screen.getByRole('alertdialog'));
    expect(dialog.getByText(t.confirmCancel.paid)).toBeInTheDocument();
    expect(sent).toEqual([]);
    await userEvent.click(dialog.getByRole('button', { name: t.confirmCancel.confirm }));
    expect(await screen.findByText(t.cancelled)).toBeInTheDocument();
    expect(screen.getByText(fa.orders.reasons.cancelled_by_customer!)).toBeInTheDocument();
    expect(sent).toEqual([{ path: `/orders/${current.id}/cancel`, body: {} }]);
  });

  it.each(['SHIPPED', 'DELIVERED', 'CANCELLED', 'REJECTED'] as const)('offers nothing for %s', async (status) => {
    current = fullOrder(status);
    open();
    expect(await screen.findByText('Dune')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.cancel })).toBeNull();
    expect(screen.queryByRole('button', { name: new RegExp(t.payAgain) })).toBeNull();
  });
});

describe('not found', () => {
  it.each([
    ['another customer’s order (404)', () => problem('not-found', 404)],
    ['an id that is not a UUID (422)', () => problem('validation-error', 422)],
    ['an order an admin may read, but does not own', () => Response.json({ ...fullOrder('CONFIRMED'), userId: 'user-2' })],
  ])('%s', async (_name, answer) => {
    vi.stubGlobal('fetch', async () => answer());
    open();
    expect(await screen.findByText(t.notFound)).toBeInTheDocument();
    expect(screen.queryByText('Dune')).toBeNull();
    expect(screen.getByRole('link', { name: t.back })).toHaveAttribute('href', '/orders');
  });
});

it('lists my orders page by page, each with a link', async () => {
  const urls: string[] = [];
  vi.stubGlobal('fetch', async (request: Request) => {
    urls.push(request.url);
    return Response.json({ items: [current], page: 1, limit: 10, total: 11 });
  });
  render(<MyOrdersList />, { wrapper: Providers });
  expect(await screen.findByRole('link', { name: current.id.slice(0, 8) })).toHaveAttribute('href', `/orders/${current.id}`);
  expect(urls[0]).toMatch(/\/bff\/api\/orders\?page=1&limit=10$/);
  expect(screen.getByRole('button', { name: fa.common.table.next })).toBeEnabled();
});

it('invites a customer without orders to the shop', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ items: [], page: 1, limit: 10, total: 0 }));
  render(<MyOrdersList />, { wrapper: Providers });
  expect(await screen.findByText(fa.account.orders.empty)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: fa.shop.cart.browse })).toHaveAttribute('href', '/books');
});

it.each([
  ['CONFIRMED', fa.orders.progress.confirmed],
  ['SHIPPED', fa.orders.progress.shipped],
  ['DELIVERED', fa.orders.progress.delivered],
] as const)('shows how far a paid order is: %s', async (status, step) => {
  current = fullOrder(status);
  open();
  expect((await screen.findByText(step)).closest('li')).toHaveAttribute('aria-current', 'step');
});

it('marks the open page in the account menu', () => {
  render(<AccountNav userName="Sara" />, { wrapper: Providers });
  const menu = within(screen.getByRole('navigation', { name: fa.account.menu }));
  expect(menu.getByRole('link', { name: fa.account.orders.title })).toHaveAttribute('aria-current', 'page');
  expect(menu.getByRole('link', { name: fa.account.profile.title })).not.toHaveAttribute('aria-current');
});

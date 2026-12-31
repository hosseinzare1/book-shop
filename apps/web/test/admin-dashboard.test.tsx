import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { AdminNav } from '@/components/admin/admin-nav';
import { Dashboard } from '@/features/admin-dashboard/dashboard';
import { axisStep, SalesChart } from '@/features/admin-dashboard/sales-chart';
import type { OrderStats } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { problemMessages } from '@/messages/fa/errors';
import { book, fullOrder, problem } from './shop-data';

const pathname = vi.hoisted(() => ({ current: '/admin' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

const t = fa.adminDashboard;
const irr = (amountMinor: number) => ({ amountMinor, currency: 'IRR' as const });
const stats = (days: number): OrderStats => ({
  days,
  sales: irr(12_000_000),
  orderCount: 3,
  byStatus: [{ status: 'CONFIRMED', count: 4 }, { status: 'PAYMENT_FAILED', count: 2 }],
  daily: [
    { date: '2026-12-30', sales: irr(4_000_000), orderCount: 1 },
    { date: '2026-12-31', sales: irr(8_000_000), orderCount: 2 },
  ],
});
let answerStats: (days: number) => Response;
let sold: number;

beforeEach(() => {
  answerStats = (days) => Response.json(stats(days));
  sold = 9;
  vi.stubGlobal('fetch', async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/stats')) return answerStats(Number(url.searchParams.get('days')));
    if (url.pathname.endsWith('/admin/orders')) return Response.json({ items: [fullOrder('CONFIRMED')], page: 1, limit: 6, total: 1 });
    const item = url.searchParams.get('sort') === 'stock_asc' ? book('low', { available: 2 }) : { ...book('hit'), soldCount: sold };
    return Response.json({ items: [item], page: 1, limit: 6, total: 1 });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('Dashboard', () => {
  it('shows the figures, with links to the orders that need work', async () => {
    render(<Dashboard />, { wrapper: Providers });
    expect(await screen.findByRole('link', { name: new RegExp(`${t.toShip}.*۴`) })).toHaveAttribute('href', '/admin/orders?status=CONFIRMED');
    expect(screen.getByRole('link', { name: new RegExp(`${t.failed}.*۲`) })).toHaveAttribute('href', '/admin/orders?status=PAYMENT_FAILED');
    expect(await screen.findByRole('link', { name: 'sara@example.com' })).toHaveAttribute('href', `/admin/orders/${fullOrder('CONFIRMED').id}`);
    expect(await screen.findByRole('link', { name: 'Book low' })).toHaveAttribute('href', '/admin/books/low');
    expect(await screen.findByText(t.sold('۹'))).toBeInTheDocument();
  });

  it('asks for another period', async () => {
    const asked: number[] = [];
    answerStats = (days) => (asked.push(days), Response.json(stats(days)));
    render(<Dashboard />, { wrapper: Providers });
    await userEvent.click(screen.getByRole('button', { name: t.days('۳۰') }));
    expect((await screen.findAllByText(t.salesHint('۳۰'))).length).toBe(2);
    expect(asked).toEqual([14, 30]);
  });

  it('still shows orders and books when the statistics fail, and says when nothing was sold', async () => {
    answerStats = () => problem('validation-error', 422);
    sold = 0;
    render(<Dashboard />, { wrapper: Providers });
    expect(await screen.findByText(problemMessages['validation-error']!)).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Book low' })).toBeInTheDocument();
    expect(await screen.findByText(t.noBestSellers)).toBeInTheDocument();
  });
});

describe('SalesChart', () => {
  it('describes itself and has the same numbers in a table, newest day first', () => {
    render(<SalesChart stats={stats(2)} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(/۱٬۲۰۰٬۰۰۰ تومان.*۱۰ دی، ۸۰۰٬۰۰۰ تومان/);
    const rows = within(screen.getByRole('table', { hidden: true })).getAllByRole('row', { hidden: true });
    expect(rows.map((row) => row.textContent)).toEqual([t.day + t.sales + t.orders, '۱۰ دی۸۰۰٬۰۰۰ تومان۲', '۹ دی۴۰۰٬۰۰۰ تومان۱']);
  });

  it('says so when there were no sales', () => {
    const empty = { ...stats(2), daily: stats(2).daily.map((day) => ({ ...day, sales: irr(0), orderCount: 0 })) };
    render(<SalesChart stats={empty} />);
    expect(screen.getByRole('img')).toHaveAccessibleName(t.noSales);
  });

  it.each([[0, 0.2], [7, 2], [100, 50], [800_000, 200_000], [1_250_000, 500_000]])('axis up to %i in steps of %d', (max, step) => {
    expect(axisStep(max)).toBeCloseTo(step);
  });
});

it.each([['/admin', fa.common.nav.dashboard], ['/admin/orders/1', fa.common.nav.orders]])('marks one menu item on %s', (path, label) => {
  pathname.current = path;
  render(<AdminNav />);
  expect(screen.getAllByRole('link', { current: 'page' }).map((link) => link.textContent)).toEqual([label]);
});

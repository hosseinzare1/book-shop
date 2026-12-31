import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { AdjustStockButton } from '@/features/admin-books/adjust-stock-dialog';
import type { Book } from '@/lib/api/types';
import { problemMessages } from '@/messages/fa/errors';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

const book: Book = {
  id: 'dune',
  isbn: '9780441172719',
  title: 'Dune',
  slug: 'dune',
  authors: ['Frank Herbert'],
  description: null,
  categories: ['science-fiction'],
  publisher: null,
  publishedYear: 1965,
  language: 'en',
  pages: 412,
  price: { amountMinor: 4500000, currency: 'IRR' },
  stock: { available: 3, reserved: 1 },
  soldCount: 0,
  inStock: true,
  coverUrl: null,
  openLibraryId: null,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
};

const requests: Request[] = [];
let stockResponse: () => Response;

beforeEach(() => {
  requests.length = 0;
  stockResponse = () => Response.json({ ...book, stock: { available: 8, reserved: 1 } });
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    return stockResponse();
  });
});
afterEach(() => vi.unstubAllGlobals());

it('adds copies and shows the Persian insufficient-stock error', async () => {
  render(<AdjustStockButton book={book} />, { wrapper: Providers });
  await userEvent.click(screen.getByRole('button', { name: 'تغییر موجودی' }));
  expect(screen.getByText('موجودی قابل فروش: ۳')).toBeInTheDocument();
  expect(screen.getByText('موجودی رزروشده: ۱')).toBeInTheDocument();

  await userEvent.type(screen.getByLabelText('مقدار تغییر'), '5');
  await userEvent.click(screen.getByRole('button', { name: 'ثبت تغییر' }));
  await waitFor(() => expect(requests).toHaveLength(1));
  expect(requests[0]!.method).toBe('PATCH');
  expect(new URL(requests[0]!.url).pathname).toBe('/bff/api/books/dune/stock');
  expect(await requests[0]!.clone().json()).toEqual({ delta: 5 });
  expect(await screen.findByText('موجودی به‌روز شد.')).toBeInTheDocument();

  stockResponse = () =>
    Response.json(
      { type: 'https://bookshop.example/problems/insufficient-stock', title: 'No', status: 409 },
      { status: 409 },
    );
  await userEvent.click(screen.getByRole('button', { name: 'تغییر موجودی' }));
  await userEvent.type(screen.getByLabelText('مقدار تغییر'), '-9');
  await userEvent.click(screen.getByRole('button', { name: 'ثبت تغییر' }));
  expect(await screen.findByText(problemMessages['insufficient-stock']!)).toBeInTheDocument();
});

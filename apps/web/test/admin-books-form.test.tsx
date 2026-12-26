import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { BookEditor } from '@/features/admin-books/book-editor';
import { BookForm } from '@/features/admin-books/book-form';
import { DeleteBookButton } from '@/features/admin-books/delete-book-button';
import type { Book, Category } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { fieldErrorMessages } from '@/messages/fa/errors';
import { failBackgroundReload } from './background-reload';
import { book as bookData } from './shop-data';

const push = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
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
  stock: { available: 3, reserved: 0 },
  inStock: true,
  coverUrl: null,
  openLibraryId: null,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
};

const categories: Category[] = [{ slug: 'science-fiction', name: 'علمی‌تخیلی', bookCount: 1 }];
const requests: Request[] = [];

beforeEach(() => {
  requests.length = 0;
  push.mockReset();
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    const url = new URL(request.url);
    if (url.pathname === '/bff/api/categories') return Response.json({ items: categories });
    if (request.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json(book, { status: 201 });
  });
});
afterEach(() => vi.unstubAllGlobals());

it('shows field errors without sending an empty form', async () => {
  render(<BookForm />, { wrapper: Providers });
  await userEvent.click(screen.getByRole('button', { name: 'ثبت کتاب' }));
  expect(await screen.findAllByText(fieldErrorMessages.required!)).not.toHaveLength(0);
  expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
});

it('shows a format error for an invalid ISBN', async () => {
  render(<BookForm />, { wrapper: Providers });
  await screen.findByText('علمی‌تخیلی');
  await userEvent.type(screen.getByLabelText('عنوان'), 'Dune');
  await userEvent.type(screen.getByLabelText('نویسندگان'), 'Frank Herbert');
  await userEvent.type(screen.getByLabelText('شابک'), '123');
  await userEvent.click(screen.getByLabelText('علمی‌تخیلی'));
  await userEvent.type(screen.getByLabelText('قیمت'), '450000');
  await userEvent.click(screen.getByRole('button', { name: 'ثبت کتاب' }));
  expect(await screen.findByText(fieldErrorMessages.invalid_format!)).toBeInTheDocument();
  expect(requests.filter((request) => request.method === 'POST')).toHaveLength(0);
});

it('asks for confirmation before deleting a book', async () => {
  render(<DeleteBookButton book={book} />, { wrapper: Providers });
  await userEvent.click(screen.getByRole('button', { name: 'حذف کتاب' }));
  expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(0);

  await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'حذف کتاب' }));
  await waitFor(() => expect(requests.some((request) => request.method === 'DELETE')).toBe(true));
  expect(new URL(requests.find((request) => request.method === 'DELETE')!.url).pathname).toBe('/bff/api/books/dune');
  expect(push).toHaveBeenCalledWith('/admin/books');
});

it('keeps the changes to a book when a reload in the background fails', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    vi.stubGlobal('fetch', async (request: Request) =>
      Response.json(request.url.endsWith('/categories') ? { items: [] } : bookData('dune')),
    );
    render(<BookEditor bookId="dune" />, { wrapper: Providers });
    const publisher = await screen.findByLabelText(fa.adminBooks.form.publisher);
    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).type(publisher, ' Books');
    expect(await failBackgroundReload()).toBeGreaterThanOrEqual(2);
    expect(screen.getByLabelText(fa.adminBooks.form.publisher)).toHaveValue('Ace Books');
  } finally {
    vi.useRealTimers();
  }
});

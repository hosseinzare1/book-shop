import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { BookDetail } from '@/features/catalog/book-detail';
import { Catalog } from '@/features/catalog/catalog';
import { fa } from '@/messages/fa';
import { problemMessages } from '@/messages/fa/errors';
import { book, problem } from './shop-data';

vi.mock('next/navigation', () => ({
  usePathname: () => '/books',
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const t = fa.shop.catalog;
let requests: URL[];
let books: () => Response;

beforeEach(() => {
  requests = [];
  books = () => Response.json({ items: [book('a'), book('b', { available: 0 })], page: 1, limit: 12, total: 30 });
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/categories')) return Response.json({ items: [{ slug: 'fantasy', name: 'فانتزی', bookCount: 2 }] });
    if (url.pathname.endsWith('/books/a')) return Response.json(book('a', { available: 2 }));
    requests.push(url);
    return books();
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('reads search, filters, sort and page from the URL', async () => {
  window.history.replaceState(null, '', '/books?q=dune&category=fantasy&inStock=true&sort=price_asc&page=2');
  render(<Catalog />, { wrapper: Providers });
  const card = await screen.findByRole('link', { name: /Book a/ });
  expect(card).toHaveAttribute('href', '/books/a');
  expect(card.querySelector('img')).toHaveAttribute('src', 'https://covers.openlibrary.org/b/id/a-M.jpg');
  expect(screen.getByText(fa.shop.book.outOfStock)).toBeInTheDocument();
  expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({
    q: 'dune', category: 'fantasy', inStock: 'true', sort: 'price_asc', page: '2', limit: '12',
  });
});

it('ignores an unknown sort and writes filters and page to the URL', async () => {
  window.history.replaceState(null, '', '/books?sort=nonsense&page=2');
  render(<Catalog />, { wrapper: Providers });
  await screen.findByText('Book a');
  expect(requests[0]!.searchParams.has('sort')).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: fa.common.table.next }));
  expect(window.location.search).toContain('page=2');
  await userEvent.click(screen.getByRole('checkbox', { name: t.inStock }));
  expect(window.location.search).toBe('?sort=nonsense&inStock=true'); // back to page 1
});

it('shows the empty and the error state', async () => {
  books = () => Response.json({ items: [], page: 1, limit: 12, total: 0 });
  const { unmount } = render(<Catalog />, { wrapper: Providers });
  expect(await screen.findByText(t.empty)).toBeInTheDocument();
  unmount();
  books = () => problem('validation-error', 422);
  render(<Catalog />, { wrapper: Providers });
  expect(await screen.findByText(problemMessages['validation-error']!)).toBeInTheDocument();
});

it('shows one book with its large cover, price, stock and category', async () => {
  const { container } = render(<BookDetail bookId="a" />, { wrapper: Providers });
  expect(await screen.findByRole('heading', { name: 'Book a' })).toBeInTheDocument();
  expect(container.querySelector('img')).toHaveAttribute('src', 'https://covers.openlibrary.org/b/id/a-L.jpg');
  expect(screen.getByText('۱۰۰٬۰۰۰ تومان')).toBeInTheDocument();
  expect(screen.getByText(fa.shop.book.lowStock('۲'))).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'فانتزی' })).toHaveAttribute('href', '/books?category=fantasy');
  expect(screen.getByText('۱۹۶۵')).toBeInTheDocument();
});

import { cleanup, render, screen, within } from '@testing-library/react';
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
  books = () => Response.json({ items: [book('a'), book('b', { available: 0 })], page: 1, limit: 20, total: 45 });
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
  expect(card.querySelector('img')).toHaveAttribute('src', '/covers/1-L.jpg');
  expect(screen.getByText(fa.shop.book.outOfStock)).toBeInTheDocument();
  expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({
    q: 'dune', category: 'fantasy', inStock: 'true', sort: 'price_asc', page: '2', limit: '20',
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

it('filters by category and price, shows both as chips and clears them', async () => {
  render(<Catalog />, { wrapper: Providers });
  const filters = within(screen.getByRole('complementary', { name: t.filters }));
  await userEvent.click(await filters.findByRole('button', { name: /فانتزی/ }));
  await userEvent.click(filters.getByRole('button', { name: t.priceBetween('۳۰۰٬۰۰۰', '۶۰۰٬۰۰۰') }));
  expect(window.location.search).toBe('?category=fantasy&price=300-600');
  cleanup();

  // The mocked router does not follow the address bar, so open the new address.
  render(<Catalog />, { wrapper: Providers });
  expect(await screen.findByRole('heading', { level: 1, name: 'فانتزی' })).toBeInTheDocument();
  // Toman in the page, rials in the API.
  expect(Object.fromEntries(requests.at(-1)!.searchParams)).toMatchObject({ category: 'fantasy', minPrice: '3000000', maxPrice: '6000000' });
  await userEvent.click(screen.getByRole('button', { name: t.removeFilter('فانتزی') }));
  expect(window.location.search).toBe('?price=300-600');
  await userEvent.click(screen.getByRole('button', { name: t.clearAll }));
  expect(window.location.search).toBe('');
});

it('has the same filters in a drawer for phones, and ignores an unknown price', async () => {
  window.history.replaceState(null, '', '/books?price=nonsense');
  render(<Catalog />, { wrapper: Providers });
  await screen.findByText('Book a');
  expect(requests[0]!.searchParams.has('minPrice')).toBe(false);
  await userEvent.click(screen.getByRole('button', { name: t.filters }));
  const drawer = within(await screen.findByRole('dialog'));
  await userEvent.click(drawer.getByRole('button', { name: t.priceUpTo('۳۰۰٬۰۰۰') }));
  expect(window.location.search).toBe('?price=0-300');
  await userEvent.click(drawer.getByRole('button', { name: t.showResults('۴۵') }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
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
  expect(container.querySelector('img')).toHaveAttribute('src', '/covers/1-L.jpg');
  expect(screen.getAllByText('۱۰۰٬۰۰۰ تومان')[0]).toBeInTheDocument();
  expect(screen.getByText(fa.shop.book.lowStock('۲'))).toBeInTheDocument();
  expect(await screen.findByRole('link', { name: 'فانتزی' })).toHaveAttribute('href', '/books?category=fantasy');
  expect(screen.getByText('۱۹۶۵')).toBeInTheDocument();
  // More books by the author and from the category, without this one.
  for (const title of [fa.shop.book.sameAuthor, fa.shop.book.similar]) {
    const shelf = within(await screen.findByRole('region', { name: title }));
    expect(await shelf.findByRole('link', { name: /Book b/ })).toBeInTheDocument();
    expect(shelf.queryByRole('link', { name: /Book a/ })).not.toBeInTheDocument();
  }
});

it('folds a long description', async () => {
  const text = 'A very long story. '.repeat(50);
  vi.stubGlobal('fetch', vi.fn(async (request: Request) =>
    new URL(request.url).pathname.endsWith('/books/a')
      ? Response.json({ ...book('a'), description: text })
      : Response.json({ items: [], page: 1, limit: 12, total: 0 }),
  ));
  render(<BookDetail bookId="a" />, { wrapper: Providers });
  const button = await screen.findByRole('button', { name: fa.shop.book.showMore });
  expect(button).toHaveAttribute('aria-expanded', 'false');
  await userEvent.click(button);
  expect(screen.getByRole('button', { name: fa.shop.book.showLess })).toHaveAttribute('aria-expanded', 'true');
});

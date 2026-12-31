import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { BooksList } from '@/features/admin-books/books-list';
import type { Book, Category } from '@/lib/api/types';

/** A small stand-in for the Next.js router: it reads the address bar, like the real one. */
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

const book = (id: string, title: string): Book => ({
  id,
  isbn: '9780441172719',
  title,
  slug: title.toLowerCase(),
  authors: ['Frank Herbert'],
  description: null,
  categories: ['science-fiction'],
  publisher: null,
  publishedYear: 1965,
  language: 'en',
  pages: 412,
  price: { amountMinor: 4500000, currency: 'IRR' },
  stock: { available: 3, reserved: 0 },
  soldCount: 0,
  inStock: true,
  coverUrl: null,
  openLibraryId: null,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
});

const categories: Category[] = [{ slug: 'science-fiction', name: 'علمی‌تخیلی', bookCount: 1 }];

const requests: Request[] = [];

beforeEach(() => {
  requests.length = 0;
  window.history.replaceState(null, '', '/admin/books?page=2');
  vi.stubGlobal('fetch', async (request: Request) => {
    requests.push(request);
    const url = new URL(request.url);
    if (url.pathname === '/bff/api/categories') return Response.json({ items: categories });
    return Response.json({ items: [book('dune', 'Dune')], page: 2, limit: 20, total: 45 });
  });
});
afterEach(() => vi.unstubAllGlobals());

const renderPage = () => render(<BooksList />, { wrapper: Providers });
const lastBooksUrl = () => new URL(requests.filter((request) => new URL(request.url).pathname === '/bff/api/books').at(-1)!.url);

it('loads the page from the URL, and a search goes back to page 1', async () => {
  renderPage();
  expect(await screen.findByText('Dune')).toBeInTheDocument();
  expect(lastBooksUrl().pathname + lastBooksUrl().search).toBe('/bff/api/books?page=2&limit=20');
  expect(screen.getByText('علمی‌تخیلی')).toBeInTheDocument();

  await userEvent.type(screen.getByRole('searchbox'), 'harry');
  await waitFor(() => expect(window.location.search).toBe('?q=harry'));
  await waitFor(() => expect(lastBooksUrl().search).toBe('?q=harry&page=1&limit=20'));

  await userEvent.click(screen.getByRole('button', { name: 'بعدی' }));
  expect(window.location.search).toBe('?q=harry&page=3');
});

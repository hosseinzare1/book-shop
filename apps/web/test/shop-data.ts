/** Small builders for storefront tests. */
import type { Book, OrderStatus } from '@/lib/api/types';

export const problem = (slug: string, status: number, extra: object = {}) =>
  Response.json({ type: `https://bookshop.example/problems/${slug}`, title: 'English', status, ...extra }, { status });

export function book(id: string, { price = 1_000_000, available = 5 } = {}): Book {
  return {
    id,
    isbn: '9780441172719',
    title: `Book ${id}`,
    slug: id,
    authors: ['Frank Herbert'],
    description: 'A desert planet.',
    categories: ['fantasy'],
    publisher: 'Ace',
    publishedYear: 1965,
    language: 'en',
    pages: 896,
    price: { amountMinor: price, currency: 'IRR' },
    stock: { available, reserved: 0 },
    inStock: available > 0,
    coverUrl: `https://covers.openlibrary.org/b/id/${id}-L.jpg`,
    openLibraryId: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  };
}

export const order = (status: OrderStatus, { reason = null as string | null, payment = null as string | null } = {}) => ({
  id: 'order-1',
  status,
  payment: { status: payment },
  statusHistory: [{ fromStatus: null, toStatus: status, reason, at: '2026-12-01T08:00:00.000Z' }],
});

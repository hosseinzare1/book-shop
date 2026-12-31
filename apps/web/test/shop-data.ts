/** Small builders for storefront tests. */
import type { Address, Book, Order, OrderStatus } from '@/lib/api/types';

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
    soldCount: 0,
    inStock: available > 0,
    coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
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

/** An order with every field the API returns. */
export const fullOrder = (status: OrderStatus): Order => ({
  id: '01a2b0fa-b31b-7cd1-9ee4-c6a1f7075fab',
  userId: 'user-1',
  customerEmail: 'sara@example.com',
  customerName: 'Sara Ahmadi',
  customerPhone: '+989121234567',
  status,
  total: { amountMinor: 4500000, currency: 'IRR' },
  itemCount: 1,
  createdAt: '2026-12-22T10:00:00.000Z',
  updatedAt: '2026-12-22T10:00:00.000Z',
  items: [
    {
      bookId: 'book-1',
      title: 'Dune',
      unitPrice: { amountMinor: 4500000, currency: 'IRR' },
      quantity: 1,
      lineTotal: { amountMinor: 4500000, currency: 'IRR' },
    },
  ],
  shippingAddress: {
    recipientName: 'Sara Ahmadi',
    phone: '+989121234567',
    province: 'تهران',
    city: 'تهران',
    line1: 'خیابان آزادی',
    line2: null,
    postalCode: '1458889694',
    country: 'IR',
  },
  payment: { paymentId: 'pay-1', status: 'SUCCEEDED', failureCode: null, attempts: 1 },
  statusHistory: [{ fromStatus: null, toStatus: status, reason: null, at: '2026-12-22T10:00:00.000Z' }],
});

export const address = (id: string, extra: Partial<Address> = {}): Address => ({
  id,
  recipientName: 'Ali Rezaei',
  phone: '+989351234567',
  province: 'فارس',
  city: 'شیراز',
  line1: 'خیابان زند',
  line2: null,
  postalCode: '7134567890',
  country: 'IR',
  isDefault: false,
  createdAt: '2026-12-01T08:00:00.000Z',
  updatedAt: '2026-12-01T08:00:00.000Z',
  ...extra,
});

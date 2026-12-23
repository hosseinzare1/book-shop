import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { AddToCart } from '@/features/cart/add-to-cart';
import { MAX_BOOKS, useCart } from '@/features/cart/cart-store';
import { CartView } from '@/features/cart/cart-view';
import { fa } from '@/messages/fa';
import { book, problem } from './shop-data';

const t = fa.shop.cart;
let books: Record<string, ReturnType<typeof book>>;

beforeEach(() => {
  localStorage.clear();
  useCart.setState({ items: [] });
  books = { a: book('a', { price: 1_000_000, available: 3 }), b: book('b', { price: 2_000_000, available: 20 }) };
  vi.stubGlobal('fetch', vi.fn(async (request: Request) => {
    const found = books[request.url.split('/').pop()!];
    return found ? Response.json(found) : problem('not-found', 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

it('saves only ids and quantities in the browser and respects the API limits', () => {
  const { setQuantity } = useCart.getState();
  setQuantity('a', 99);
  expect(JSON.parse(localStorage.getItem('bookshop-cart')!).state).toEqual({ items: [{ bookId: 'a', quantity: 10 }] });
  for (let i = 0; i < 30; i += 1) setQuantity(`book-${i}`, 1);
  expect(useCart.getState().items).toHaveLength(MAX_BOOKS);
  setQuantity('a', 0);
  expect(useCart.getState().items.some((item) => item.bookId === 'a')).toBe(false);
});

it('adds a book until the stock is used up', async () => {
  render(<AddToCart bookId="a" available={1} />, { wrapper: Providers });
  const add = screen.getByRole('button', { name: fa.shop.book.addToCart });
  await userEvent.click(add);
  await userEvent.click(add);
  expect(await screen.findByText(fa.shop.book.noMoreStock)).toBeInTheDocument();
  expect(useCart.getState().items).toEqual([{ bookId: 'a', quantity: 1 }]);
});

it('shows current prices, changes the quantity and updates the total', async () => {
  useCart.setState({ items: [{ bookId: 'a', quantity: 2 }, { bookId: 'b', quantity: 1 }] });
  render(<CartView />, { wrapper: Providers });
  expect(await screen.findByText('۴۰۰٬۰۰۰ تومان')).toBeInTheDocument();

  const row = screen.getByText('Book a').closest('li')!;
  await userEvent.click(within(row).getByRole('button', { name: t.increase }));
  expect(await screen.findByText('۵۰۰٬۰۰۰ تومان')).toBeInTheDocument();
  expect(within(row).getByRole('button', { name: t.increase })).toBeDisabled(); // only 3 in stock
  expect(screen.getByRole('link', { name: t.checkout })).toHaveAttribute('href', '/checkout');
});

it('blocks the checkout while a book is sold out or no longer sold', async () => {
  books.a = book('a', { price: 1_000_000, available: 0 });
  useCart.setState({ items: [{ bookId: 'a', quantity: 1 }, { bookId: 'gone', quantity: 1 }, { bookId: 'b', quantity: 1 }] });
  render(<CartView />, { wrapper: Providers });
  expect(await screen.findByText(t.outOfStock)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: t.checkout })).toBeDisabled();

  for (const text of [t.outOfStock, t.unavailable]) {
    await userEvent.click(within(screen.getByText(text).closest('li')!).getByRole('button', { name: t.remove }));
  }
  expect(await screen.findByRole('link', { name: t.checkout })).toBeInTheDocument();
});

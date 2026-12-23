import { useQueries } from '@tanstack/react-query';
import { bookQuery } from '@/features/catalog/queries';
import type { Book, Money } from '@/lib/api/types';
import { ApiError } from '@/lib/problem';
import { useCartItems } from './cart-store';

/** `book` is null when the shop no longer sells it. */
export type CartLine = { bookId: string; quantity: number; book: Book | null };

/** The cart joined with the current title, price and stock of every book. */
export function useCartLines() {
  const items = useCartItems();
  const results = useQueries({ queries: (items ?? []).map((item) => bookQuery(item.bookId)) });
  const isGone = (error: unknown) => error instanceof ApiError && error.slug === 'not-found';

  const lines: CartLine[] = (items ?? []).map((item, index) => {
    const result = results[index];
    return { ...item, book: isGone(result?.error) ? null : (result?.data ?? null) };
  });
  const total: Money = {
    amountMinor: lines.reduce((sum, { book, quantity }) => sum + (book?.price.amountMinor ?? 0) * quantity, 0),
    currency: 'IRR',
  };

  return {
    lines,
    total,
    /** Every book can be bought in the chosen quantity. */
    canBuy: lines.length > 0 && lines.every(({ book, quantity }) => book && quantity <= book.stock.available),
    isPending: !items || results.some((result) => result.isPending),
    error: results.find((result) => result.error && !isGone(result.error))?.error ?? null,
    refetch: () => results.forEach((result) => void result.refetch()),
  };
}

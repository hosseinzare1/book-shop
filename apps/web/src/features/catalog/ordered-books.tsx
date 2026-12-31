'use client';

import { useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { BookCover } from '@/components/shared/book-cover';
import type { Order } from '@/lib/api/types';
import { formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { bookQuery } from './queries';

/** The books of an order with their covers, and the total. An order keeps titles and prices, but no covers. */
export function OrderedBooks({ order, booksPath = '/books' }: { order: Order; booksPath?: '/books' | '/admin/books' }) {
  // A book that is no longer sold has no answer here. It shows its drawn cover.
  const books = useQueries({ queries: order.items.map((item) => bookQuery(item.bookId)) });
  return (
    <>
      <ul className="divide-y">
        {order.items.map((item, index) => (
          <li key={item.bookId} className="flex items-center gap-4 py-3 first:pt-0">
            <BookCover url={books[index]?.data?.coverUrl ?? null} title={item.title} className="w-12" />
            <div className="min-w-0 flex-1">
              <Link href={`${booksPath}/${item.bookId}`} prefetch={false} className="line-clamp-2 leading-snug font-bold hover:underline">
                <bdi>{item.title}</bdi>
              </Link>
              <p className="text-muted-foreground mt-0.5 text-sm">
                {formatNumber(item.quantity)} × {formatMoney(item.unitPrice)}
              </p>
            </div>
            <span className="shrink-0 font-bold">{formatMoney(item.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 border-t pt-4 text-lg font-extrabold">
        <span>{fa.shop.cart.total}</span>
        <span>{formatMoney(order.total)}</span>
      </p>
    </>
  );
}

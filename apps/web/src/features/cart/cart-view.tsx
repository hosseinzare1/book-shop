'use client';

import { Minus, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { BookCover } from '@/components/shared/book-cover';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { mediumCover } from '@/features/catalog/cover-url';
import { formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { MAX_QUANTITY, useCart } from './cart-store';
import { useCartLines, type CartLine } from './use-cart-lines';

const t = fa.shop.cart;

export function CartView() {
  const { lines, total, canBuy, isPending, error, refetch } = useCartLines();

  if (isPending) return <LoadingState />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (lines.length === 0) return <EmptyCart />;

  return (
    <div className="grid items-start gap-6 md:grid-cols-[1fr_18rem]">
      <ul className="bg-card divide-y rounded-lg border">
        {lines.map((line) => (
          <CartRow key={line.bookId} line={line} />
        ))}
      </ul>
      <div className="bg-card space-y-4 rounded-lg border p-4">
        <p className="flex justify-between gap-2 font-bold">
          <span>{t.total}</span>
          <span>{formatMoney(total)}</span>
        </p>
        {canBuy ? (
          <Button asChild className="w-full">
            {/* No prefetch: signed-out visitors are sent to the login page. */}
            <Link href="/checkout" prefetch={false}>{t.checkout}</Link>
          </Button>
        ) : (
          <Button disabled className="w-full">{t.checkout}</Button>
        )}
      </div>
    </div>
  );
}

export function EmptyCart() {
  return (
    <div className="pb-8 text-center">
      <EmptyState message={t.empty} />
      <Button asChild>
        <Link href="/books">{t.browse}</Link>
      </Button>
    </div>
  );
}

function CartRow({ line: { bookId, quantity, book } }: { line: CartLine }) {
  const setQuantity = useCart((state) => state.setQuantity);
  const available = book?.stock.available ?? 0;
  const problem = !book
    ? t.unavailable
    : available === 0
      ? t.outOfStock
      : quantity > available
        ? t.notEnough(formatNumber(available))
        : null;

  return (
    <li className="flex gap-4 p-4">
      <BookCover url={mediumCover(book?.coverUrl ?? null)} className="h-24 w-16" />
      <div className="min-w-0 flex-1 space-y-2">
        {book && (
          <>
            <Link href={`/books/${bookId}`} className="block font-semibold hover:underline">
              <bdi>{book.title}</bdi>
            </Link>
            <p className="text-muted-foreground text-sm">{formatMoney(book.price)}</p>
          </>
        )}
        {problem && <p role="alert" className="text-destructive text-sm">{problem}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {book && (
            <div role="group" aria-label={t.quantity} className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t.increase}
                disabled={quantity >= Math.min(available, MAX_QUANTITY)}
                onClick={() => setQuantity(bookId, quantity + 1)}
              >
                <Plus aria-hidden />
              </Button>
              <span aria-live="polite" className="w-8 text-center text-sm">{formatNumber(quantity)}</span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={t.decrease}
                disabled={quantity <= 1}
                onClick={() => setQuantity(bookId, quantity - 1)}
              >
                <Minus aria-hidden />
              </Button>
            </div>
          )}
          <Button variant="ghost" size="sm" onClick={() => setQuantity(bookId, 0)}>
            <Trash2 aria-hidden />
            {t.remove}
          </Button>
          {book && (
            <span className="ms-auto text-sm font-medium">
              {formatMoney({ ...book.price, amountMinor: book.price.amountMinor * quantity })}
            </span>
          )}
        </div>
      </div>
    </li>
  );
}

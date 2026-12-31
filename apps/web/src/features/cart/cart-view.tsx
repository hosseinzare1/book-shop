'use client';

import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { BookCover } from '@/components/shared/book-cover';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { MAX_QUANTITY, useCart } from './cart-store';
import { useCartLines, type CartLine } from './use-cart-lines';

const t = fa.shop.cart;

export function CartView() {
  const { lines, total, canBuy, isPending, error, refetch } = useCartLines();

  if (isPending) return <CartSkeleton />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;
  if (lines.length === 0) return <EmptyCart />;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
      <ul className="space-y-3">
        {lines.map((line) => (
          <CartRow key={line.bookId} line={line} />
        ))}
      </ul>
      <div className="bg-card space-y-5 rounded-3xl p-5 md:p-7 lg:sticky lg:top-24">
        <h2 className="font-display text-xl font-extrabold">{fa.shop.checkout.summary}</h2>
        <p className="text-muted-foreground flex justify-between gap-2 text-sm">
          <span>{t.copies}</span>
          <span>{formatNumber(lines.reduce((sum, { quantity }) => sum + quantity, 0))}</span>
        </p>
        <p className="flex justify-between gap-2 border-t pt-4 text-lg font-extrabold">
          <span>{t.total}</span>
          <span>{formatMoney(total)}</span>
        </p>
        <CheckoutLink enabled={canBuy} />
      </div>
    </div>
  );
}

export function CheckoutLink({ enabled, onClick }: { enabled: boolean; onClick?: () => void }) {
  if (!enabled) return <Button disabled size="lg" className="w-full">{t.checkout}</Button>;
  return (
    <Button asChild size="lg" className="w-full" onClick={onClick}>
      {/* No prefetch: signed-out visitors are sent to the login page. */}
      <Link href="/checkout" prefetch={false}>{t.checkout}</Link>
    </Button>
  );
}

export function EmptyCart() {
  return (
    <div className="bg-lilac flex flex-col items-center gap-4 rounded-[2rem] px-6 py-14 text-center">
      <span className="flex size-20 items-center justify-center rounded-3xl bg-white/70">
        <ShoppingBag className="size-9" aria-hidden />
      </span>
      <p role="status" className="font-display text-xl font-extrabold">{t.empty}</p>
      <Button asChild size="lg">
        <Link href="/books">{t.browse}</Link>
      </Button>
    </div>
  );
}

function CartSkeleton() {
  return (
    <div role="status" className="grid gap-4 lg:grid-cols-[1fr_22rem]">
      <span className="sr-only">{fa.common.table.loading}</span>
      <Skeleton className="h-36 rounded-3xl" />
      <Skeleton className="h-56 rounded-3xl" />
    </div>
  );
}

export function CartRow({ line: { bookId, quantity, book } }: { line: CartLine }) {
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
    <li className="bg-card flex gap-4 rounded-3xl p-4">
      <BookCover url={book?.coverUrl ?? null} title={book?.title} className="w-18 self-start md:w-20" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          {book && (
            <div className="min-w-0">
              <Link href={`/books/${bookId}`} className="line-clamp-2 leading-snug font-bold hover:underline">
                <bdi>{book.title}</bdi>
              </Link>
              <p className="text-muted-foreground mt-0.5 text-sm">{formatMoney(book.price)}</p>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground hover:text-destructive ms-auto -mt-2 -me-2 size-11"
            aria-label={t.remove}
            onClick={() => setQuantity(bookId, 0)}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
        {problem && <p role="alert" className="text-destructive text-sm font-semibold">{problem}</p>}
        {book && (
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label={t.quantity} className="bg-secondary flex items-center rounded-full p-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="hover:bg-card rounded-full"
                aria-label={t.increase}
                disabled={quantity >= Math.min(available, MAX_QUANTITY)}
                onClick={() => setQuantity(bookId, quantity + 1)}
              >
                <Plus aria-hidden />
              </Button>
              <span aria-live="polite" className="w-8 text-center font-bold">{formatNumber(quantity)}</span>
              <Button
                variant="ghost"
                size="icon"
                className="hover:bg-card rounded-full"
                aria-label={t.decrease}
                disabled={quantity <= 1}
                onClick={() => setQuantity(bookId, quantity - 1)}
              >
                <Minus aria-hidden />
              </Button>
            </div>
            <span className="font-extrabold">
              {formatMoney({ ...book.price, amountMinor: book.price.amountMinor * quantity })}
            </span>
          </div>
        )}
      </div>
    </li>
  );
}

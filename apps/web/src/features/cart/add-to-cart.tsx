'use client';

import { Check, Plus, ShoppingBag } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { useCartDrawer } from './cart-drawer';
import { MAX_BOOKS, MAX_QUANTITY, useCart, useCartItems } from './cart-store';

const t = fa.shop.book;

function useAddToCart(bookId: string, available: number, onAdded: () => void) {
  const items = useCartItems();
  const setQuantity = useCart((state) => state.setQuantity);
  const inCart = items?.find((item) => item.bookId === bookId)?.quantity ?? 0;

  function add() {
    if (!inCart && items!.length >= MAX_BOOKS) return toast.error(t.cartFull);
    if (inCart >= MAX_QUANTITY) return toast.error(t.maxQuantity);
    if (inCart >= available) return toast.error(t.noMoreStock);
    setQuantity(bookId, inCart + 1);
    onAdded();
  }
  return { add, inCart, disabled: !items || available === 0 };
}

export function AddToCart({ bookId, available }: { bookId: string; available: number }) {
  const { add, inCart, disabled } = useAddToCart(bookId, available, () => useCartDrawer.getState().setOpen(true));
  return (
    <div className="flex flex-wrap gap-3">
      <Button size="lg" className="flex-1" disabled={disabled} onClick={add}>
        <ShoppingBag aria-hidden />
        {t.addToCart}
      </Button>
      {inCart > 0 && (
        <Button asChild size="lg" variant="outline">
          <Link href="/cart">{t.goToCart}</Link>
        </Button>
      )}
    </div>
  );
}

/** The round button on a book card. */
export function QuickAdd({ bookId, title, available }: { bookId: string; title: string; available: number }) {
  const { add, inCart, disabled } = useAddToCart(bookId, available, () => toast.success(t.added));
  if (available === 0) return null;
  return (
    <Button
      size="icon-lg"
      className={cn('size-11 rounded-full shadow-md shadow-black/15', inCart === 0 && 'bg-card text-foreground hover:bg-primary hover:text-primary-foreground')}
      aria-label={t.quickAdd(title)}
      disabled={disabled}
      onClick={add}
    >
      {inCart > 0 ? <Check className="size-5" aria-hidden /> : <Plus className="size-5" aria-hidden />}
    </Button>
  );
}

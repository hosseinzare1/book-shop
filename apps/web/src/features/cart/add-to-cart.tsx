'use client';

import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { fa } from '@/messages/fa';
import { MAX_BOOKS, MAX_QUANTITY, useCart, useCartItems } from './cart-store';

export function AddToCart({ bookId, available }: { bookId: string; available: number }) {
  const t = fa.shop.book;
  const items = useCartItems();
  const setQuantity = useCart((state) => state.setQuantity);
  const inCart = items?.find((item) => item.bookId === bookId)?.quantity ?? 0;

  function add() {
    if (!inCart && items!.length >= MAX_BOOKS) return toast.error(t.cartFull);
    if (inCart >= MAX_QUANTITY) return toast.error(t.maxQuantity);
    if (inCart >= available) return toast.error(t.noMoreStock);
    setQuantity(bookId, inCart + 1);
    toast.success(t.added);
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button disabled={!items || available === 0} onClick={add}>
        <ShoppingCart aria-hidden />
        {t.addToCart}
      </Button>
      {inCart > 0 && (
        <Button asChild variant="outline">
          <Link href="/cart">{t.goToCart}</Link>
        </Button>
      )}
    </div>
  );
}

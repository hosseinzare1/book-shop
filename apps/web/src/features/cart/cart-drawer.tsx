'use client';

import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { create } from 'zustand';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { formatMoney } from '@/lib/format';
import { fa } from '@/messages/fa';
import { CartRow, CheckoutLink } from './cart-view';
import { useCartLines } from './use-cart-lines';

/**
 * "Add to cart" on a book page opens the drawer, which is part of the shop's layout. `opener` is that
 * button: Radix gives the focus back only to its own triggers.
 */
type CartDrawerState = { open: boolean; opener: Element | null; setOpen: (open: boolean) => void };

export const useCartDrawer = create<CartDrawerState>((set) => ({
  open: false,
  opener: null,
  setOpen: (open) => set(open ? { open, opener: document.activeElement } : { open }),
}));

export function CartDrawer() {
  const { open, setOpen } = useCartDrawer();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      {/* "right" is the end side in the shadcn code, which is the left side in Persian. */}
      <SheetContent
        side="right"
        className="w-full gap-0 sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const { opener } = useCartDrawer.getState();
          if (opener instanceof HTMLElement) opener.focus();
        }}
      >
        <SheetHeader className="pe-12">
          <SheetTitle className="font-display flex items-center gap-2 text-xl font-extrabold">
            <CircleCheck className="text-success size-6" aria-hidden />
            {fa.shop.book.added}
          </SheetTitle>
          <SheetDescription className="sr-only">{fa.shop.cart.title}</SheetDescription>
        </SheetHeader>
        <DrawerContent onClose={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}

function DrawerContent({ onClose }: { onClose: () => void }) {
  const { lines, total, canBuy, error, refetch } = useCartLines();
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : (
          <ul className="space-y-3">
            {lines.map((line) => <CartRow key={line.bookId} line={line} />)}
          </ul>
        )}
      </div>
      <div className="bg-card space-y-3 rounded-t-3xl p-5 shadow-[0_-8px_30px_rgb(0_0_0/0.06)]">
        <p className="flex justify-between gap-2 text-lg font-extrabold">
          <span>{fa.shop.cart.total}</span>
          <span>{formatMoney(total)}</span>
        </p>
        <CheckoutLink enabled={canBuy} onClick={onClose} />
        <div className="grid grid-cols-2 gap-2">
          <Button asChild variant="outline" onClick={onClose}>
            <Link href="/cart">{fa.shop.book.goToCart}</Link>
          </Button>
          <Button variant="ghost" onClick={onClose}>{fa.shop.cart.keepBrowsing}</Button>
        </div>
      </div>
    </>
  );
}

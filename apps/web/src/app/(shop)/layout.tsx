import type { ReactNode } from 'react';
import { CONTENT_ID, SkipLink } from '@/components/shared/skip-link';
import { ShopFooter } from '@/components/shop/shop-footer';
import { ShopHeader } from '@/components/shop/shop-header';
import { CartDrawer } from '@/features/cart/cart-drawer';
import { getSession } from '@/server/auth/session';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      <ShopHeader user={session && { name: session.name, isAdmin: session.role === 'admin' }} />
      <main id={CONTENT_ID} tabIndex={-1} className="outline-none page-grid flex-1 gap-y-6 py-4 md:gap-y-8 md:py-6">{children}</main>
      <ShopFooter />
      <CartDrawer />
    </div>
  );
}

import type { ReactNode } from 'react';
import { ShopHeader } from '@/components/shop/shop-header';
import { fa } from '@/messages/fa';
import { getSession } from '@/server/auth/session';

export default async function ShopLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  return (
    <div className="flex min-h-dvh flex-col">
      <ShopHeader user={session && { name: session.name, isAdmin: session.role === 'admin' }} />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 p-4 md:py-8">{children}</main>
      <footer className="text-muted-foreground border-t px-4 py-6 text-center text-xs">{fa.shop.footer}</footer>
    </div>
  );
}

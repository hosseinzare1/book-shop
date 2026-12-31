import type { ReactNode } from 'react';
import { AccountNav } from '@/components/shop/account-nav';
import { getSession } from '@/server/auth/session';

/** The customer's own pages, with a menu next to them. */
export default async function AccountLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-6">
      <AccountNav userName={session?.name ?? ''} />
      <div className="min-w-0 space-y-5">{children}</div>
    </div>
  );
}

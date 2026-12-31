'use client';

import { Bell, BookOpen, CreditCard, LayoutDashboard, Package, Store, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const t = fa.common.nav;

const groups: { title?: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  { items: [{ href: '/admin', label: t.dashboard, icon: LayoutDashboard }] },
  {
    title: t.sales,
    items: [
      { href: '/admin/orders', label: t.orders, icon: Package },
      { href: '/admin/payments', label: t.payments, icon: CreditCard },
    ],
  },
  { title: t.shop, items: [{ href: '/admin/books', label: t.books, icon: BookOpen }] },
  {
    title: t.people,
    items: [
      { href: '/admin/users', label: t.users, icon: Users },
      { href: '/admin/notifications', label: t.notifications, icon: Bell },
    ],
  },
];

const link = 'focus-visible:ring-highlight flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold outline-none focus-visible:ring-2';

/** The menu on the dark side of the admin pages. */
export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <div className="flex flex-1 flex-col gap-6">
      <nav aria-label={fa.common.adminPanel} className="space-y-5">
        {groups.map(({ title, items }) => (
          <div key={title ?? 'main'} className="space-y-1">
            {title && <p className="text-background/60 px-3 pb-1 text-xs">{title}</p>}
            {items.map(({ href, label, icon: Icon }) => {
              // Every admin address starts with /admin, so the dashboard needs the exact one.
              const active = pathname === href || (href !== '/admin' && pathname.startsWith(`${href}/`));
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(link, active ? 'bg-primary text-primary-foreground' : 'text-background/85 hover:bg-white/10')}
                >
                  <Icon className="size-5" aria-hidden />
                  {label}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <Link href="/" onClick={onNavigate} className={cn(link, 'text-background/85 mt-auto bg-white/10 hover:bg-white/20')}>
        <Store className="size-5" aria-hidden />
        {t.viewShop}
      </Link>
    </div>
  );
}

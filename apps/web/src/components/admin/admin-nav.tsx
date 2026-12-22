'use client';

import { Bell, BookOpen, CreditCard, Package, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const items = [
  { href: '/admin/books', label: fa.common.nav.books, icon: BookOpen },
  { href: '/admin/orders', label: fa.common.nav.orders, icon: Package },
  { href: '/admin/users', label: fa.common.nav.users, icon: Users },
  { href: '/admin/notifications', label: fa.common.nav.notifications, icon: Bell },
  { href: '/admin/payments', label: fa.common.nav.payments, icon: CreditCard },
];

export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label={fa.common.adminPanel} className="flex flex-col gap-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'hover:bg-accent focus-visible:ring-ring flex items-center gap-3 rounded-md px-3 py-2 text-sm outline-none focus-visible:ring-2',
              active && 'bg-accent text-accent-foreground font-semibold',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

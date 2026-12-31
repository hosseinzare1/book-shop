'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useLogout } from '@/features/auth/logout-button';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { accountLinks } from './account-links';

/** The menu of the account pages: a column on large screens, a row above the page on phones. */
export function AccountNav({ userName }: { userName: string }) {
  const pathname = usePathname();
  const logout = useLogout();
  return (
    <aside className="bg-card rounded-3xl p-2 lg:sticky lg:top-24 lg:p-3">
      <p className="bg-lilac mb-3 hidden items-center gap-3 rounded-2xl p-4 lg:flex">
        <span aria-hidden className="bg-foreground text-background flex size-11 shrink-0 items-center justify-center rounded-full font-bold">
          {[...userName][0]}
        </span>
        <bdi className="min-w-0 truncate font-bold">{userName}</bdi>
      </p>
      <nav aria-label={fa.account.menu} className="grid grid-cols-3 gap-1 lg:grid-cols-1">
        {accountLinks.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'focus-visible:ring-ring flex min-h-12 flex-col items-center justify-center gap-1 rounded-2xl px-2 py-2 text-xs font-semibold outline-none focus-visible:ring-2 sm:flex-row sm:gap-3 sm:text-sm lg:justify-start lg:px-4',
                active ? 'bg-primary text-primary-foreground' : 'hover:bg-accent',
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
      <Button
        variant="ghost"
        className="text-muted-foreground mt-1 hidden h-12 w-full justify-start gap-3 rounded-2xl px-4 lg:flex"
        disabled={logout.isPending}
        onClick={() => logout.mutate()}
      >
        <LogOut className="size-5" aria-hidden />
        {fa.common.actions.logout}
      </Button>
    </aside>
  );
}

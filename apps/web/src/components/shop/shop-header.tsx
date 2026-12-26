'use client';

import { ChevronDown, Search, ShoppingCart, User } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { LogoutButton } from '@/features/auth/logout-button';
import { withNext } from '@/features/auth/safe-next';
import { useCartItems } from '@/features/cart/cart-store';
import { formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';

const accountLinks = [
  { href: '/orders', label: fa.account.orders.title },
  { href: '/profile', label: fa.account.profile.title },
  { href: '/notifications', label: fa.account.notifications.title },
];

type ShopHeaderProps = { user: { name: string; isAdmin: boolean } | null };

export function ShopHeader({ user }: ShopHeaderProps) {
  const t = fa.shop.header;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const q = pathname === '/books' ? (searchParams.get('q') ?? '') : '';
  const copies = (useCartItems() ?? []).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <header className="bg-card sticky top-0 z-10 border-b">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <Link href="/" className="text-primary text-lg font-bold">
          {fa.common.appName}
        </Link>
        <Link href="/books" className="text-sm hover:underline">
          {t.books}
        </Link>
        {/* `key`: show the search of the current page, also after the back button. */}
        <Form key={q} action="/books" role="search" className="relative order-last w-full sm:order-none sm:max-w-sm sm:flex-1">
          <Search className="text-muted-foreground absolute start-3 top-1/2 size-4 -translate-y-1/2" aria-hidden />
          <Input type="search" name="q" defaultValue={q} maxLength={100} aria-label={t.search} placeholder={t.search} className="ps-9" />
        </Form>
        <div className="ms-auto flex min-w-0 items-center gap-1 text-sm">
          <Button asChild variant="ghost" size="sm">
            <Link href="/cart" aria-label={t.cart(formatNumber(copies))}>
              <ShoppingCart aria-hidden />
              {copies > 0 && (
                <span className="bg-primary text-primary-foreground min-w-5 rounded-full px-1.5 text-center text-xs leading-5">
                  {formatNumber(copies)}
                </span>
              )}
            </Link>
          </Button>
          {user ? (
            <>
              {user.isAdmin && (
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin" prefetch={false}>{fa.common.adminPanel}</Link>
                </Button>
              )}
              <AccountMenu userName={user.name} />
              <LogoutButton />
            </>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href={withNext('/login', pathname + (search && `?${search}`))}>{t.login}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}

function AccountMenu({ userName }: { userName: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={fa.account.menu}>
          <User aria-hidden />
          <bdi className="hidden max-w-32 truncate md:inline">{userName}</bdi>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {accountLinks.map(({ href, label }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>{label}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

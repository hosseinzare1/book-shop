'use client';

import { ChevronDown, LayoutDashboard, LogOut, Search, ShoppingBag, User } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Logo } from '@/components/shared/logo';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { useLogout } from '@/features/auth/logout-button';
import { withNext } from '@/features/auth/safe-next';
import { useCartItems } from '@/features/cart/cart-store';
import { useCategories } from '@/features/catalog/queries';
import { formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { accountLinks } from './account-links';
import { MobileMenu } from './mobile-menu';

export type ShopUser = { name: string; isAdmin: boolean } | null;
const t = fa.shop.header;

export function ShopHeader({ user }: { user: ShopUser }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();
  const q = pathname === '/books' ? (searchParams.get('q') ?? '') : '';
  const loginHref = withNext('/login', pathname + (search && `?${search}`));

  return (
    <header className="bg-background/90 sticky top-0 z-20 backdrop-blur-md">
      <div className="page-column flex flex-wrap items-center gap-x-2 gap-y-3 py-3 lg:gap-x-4">
        <MobileMenu user={user} loginHref={loginHref} />
        <Link href="/" className="focus-visible:ring-ring rounded-md outline-none focus-visible:ring-2">
          <Logo />
        </Link>
        <nav aria-label={t.menu} className="hidden items-center lg:flex">
          <CategoryMenu />
          <Button asChild variant="ghost">
            <Link href="/books">{t.books}</Link>
          </Button>
        </nav>
        {/* `key`: show the search of the current page, also after the back button. */}
        <Form key={q} action="/books" role="search" className="relative order-last w-full sm:order-none sm:w-auto sm:flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2" aria-hidden />
          <Input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            aria-label={t.search}
            placeholder={t.search}
            className="h-12 rounded-full border-transparent ps-11 pe-4"
          />
        </Form>
        <div className="ms-auto flex items-center gap-1 sm:ms-0">
          {user ? (
            <AccountMenu user={user} />
          ) : (
            <Button asChild variant="ghost" className="px-3">
              <Link href={loginHref}>{t.login}</Link>
            </Button>
          )}
          <CartLink />
        </div>
      </div>
    </header>
  );
}

function CartLink() {
  const copies = (useCartItems() ?? []).reduce((sum, item) => sum + item.quantity, 0);
  return (
    <Button asChild size="icon" variant={copies > 0 ? 'default' : 'ghost'} className="relative rounded-full">
      <Link href="/cart" aria-label={t.cart(formatNumber(copies))}>
        <ShoppingBag className="size-5" aria-hidden />
        {copies > 0 && (
          <span className="bg-highlight text-highlight-foreground ring-background absolute -end-1 -top-1 min-w-5 rounded-full px-1 text-center text-xs leading-5 font-bold ring-2">
            {formatNumber(copies)}
          </span>
        )}
      </Link>
    </Button>
  );
}

function CategoryMenu() {
  const categories = useCategories();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost">
          {fa.shop.home.categories}
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="grid w-80 grid-cols-2 p-2">
        {categories.data?.map((category) => (
          <DropdownMenuItem key={category.slug} asChild className="py-2">
            <Link href={`/books?category=${category.slug}`}>{category.name}</Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function AccountMenu({ user }: { user: NonNullable<ShopUser> }) {
  const logout = useLogout();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="px-3">
          <User aria-hidden />
          <span className="sr-only">{fa.account.menu}</span>
          <bdi className="hidden max-w-32 truncate lg:inline">{user.name}</bdi>
          <ChevronDown aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 p-2">
        {user.isAdmin && (
          <>
            <DropdownMenuItem asChild className="py-2">
              <Link href="/admin" prefetch={false}>
                <LayoutDashboard aria-hidden />
                {fa.common.adminPanel}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {accountLinks.map(({ href, label }) => (
          <DropdownMenuItem key={href} asChild className="py-2">
            <Link href={href}>{label}</Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2" disabled={logout.isPending} onSelect={() => logout.mutate()}>
          <LogOut aria-hidden />
          {fa.common.actions.logout}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

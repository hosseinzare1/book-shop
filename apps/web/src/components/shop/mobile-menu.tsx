'use client';

import { Menu } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useCategories } from '@/features/catalog/queries';
import { fa } from '@/messages/fa';
import { accountLinks } from './account-links';
import type { ShopUser } from './shop-header';

/** The menu of phones and tablets: everything that does not fit in the header. */
export function MobileMenu({ user, loginHref }: { user: ShopUser; loginHref: string }) {
  const [open, setOpen] = useState(false);
  const categories = useCategories();
  const link = (href: string, label: string) => (
    <Link
      key={href}
      href={href}
      prefetch={false}
      onClick={() => setOpen(false)}
      className="hover:bg-accent focus-visible:ring-ring flex min-h-11 items-center rounded-md px-3 outline-none focus-visible:ring-2"
    >
      {label}
    </Link>
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="-ms-2 lg:hidden" aria-label={fa.common.actions.openMenu}>
          <Menu className="size-5" aria-hidden />
        </Button>
      </SheetTrigger>
      {/* "left" is the start side in the shadcn code, which is the right side in Persian. */}
      <SheetContent side="left" className="bg-background w-80 gap-0 overflow-y-auto pb-6">
        <SheetHeader>
          <SheetTitle><Logo /></SheetTitle>
          <SheetDescription className="sr-only">{fa.shop.header.menu}</SheetDescription>
        </SheetHeader>
        <nav aria-label={fa.shop.header.menu} className="space-y-5 px-4">
          <div>
            {link('/books', fa.shop.header.books)}
            {!user && link(loginHref, fa.shop.header.login)}
          </div>
          <Group title={fa.shop.home.categories}>
            {categories.data?.map(({ slug, name }) => link(`/books?category=${slug}`, name))}
          </Group>
          {user && (
            <Group title={fa.account.menu}>
              {accountLinks.map(({ href, label }) => link(href, label))}
              {user.isAdmin && link('/admin', fa.common.adminPanel)}
            </Group>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t pt-4">
      <p className="text-muted-foreground px-3 pb-1 text-sm">{title}</p>
      {children}
    </div>
  );
}

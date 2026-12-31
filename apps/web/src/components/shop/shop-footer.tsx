'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { useCategories } from '@/features/catalog/queries';
import { fa } from '@/messages/fa';
import { accountLinks } from './account-links';

export function ShopFooter() {
  const categories = useCategories();
  const link = (href: string, label: string) => (
    <li key={href}>
      <Link href={href} prefetch={false} className="text-background/75 hover:text-background inline-block py-1 hover:underline">
        {label}
      </Link>
    </li>
  );

  return (
    <footer className="bg-foreground text-background mt-12 rounded-t-[2rem]">
      <div className="page-column grid gap-10 py-12 text-sm md:grid-cols-[1.3fr_1.4fr_1fr]">
        <div className="space-y-4">
          <Logo />
          <p className="text-background/75 max-w-sm">{fa.shop.home.description}</p>
        </div>
        <Column title={fa.shop.home.categories}>
          <ul className="grid grid-cols-2 gap-x-6">
            {categories.data?.map(({ slug, name }) => link(`/books?category=${slug}`, name))}
          </ul>
        </Column>
        <Column title={fa.account.menu}>
          <ul>{accountLinks.map(({ href, label }) => link(href, label))}</ul>
        </Column>
      </div>
      <div className="border-background/15 border-t">
        <p className="page-column text-background/75 py-5 text-xs">{fa.shop.footer}</p>
      </div>
    </footer>
  );
}

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title}>
      <p className="font-display mb-2 text-lg font-bold">{title}</p>
      {children}
    </nav>
  );
}

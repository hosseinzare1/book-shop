'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { BookCover } from '@/components/shared/book-cover';
import { Logo } from '@/components/shared/logo';
import { useBooks } from '@/features/catalog/queries';
import { fa } from '@/messages/fa';

/** Login and registration: the form next to a wall of covers. */
export function AuthLayout({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const books = useBooks({ sort: 'price_desc', inStock: true, limit: 12 }).data?.items ?? [];
  return (
    <main className="grid min-h-dvh gap-4 p-4 lg:grid-cols-2">
      <div className="bg-card flex flex-col rounded-[2rem] p-6 md:p-10">
        <Link href="/" className="focus-visible:ring-ring self-start rounded-lg outline-none focus-visible:ring-2">
          <Logo />
        </Link>
        <div className="m-auto w-full max-w-md py-10">
          <h1 className="font-display text-3xl font-black md:text-4xl">{title}</h1>
          <p className="text-muted-foreground mt-2 mb-8">{description}</p>
          {children}
        </div>
      </div>
      <div className="bg-primary text-primary-foreground relative isolate hidden overflow-hidden rounded-[2rem] p-10 lg:flex lg:flex-col lg:justify-end">
        <div aria-hidden className="absolute -inset-16 -z-10 grid rotate-6 grid-cols-4 content-center gap-5">
          {books.map((book) => (
            <BookCover key={book.id} url={book.coverUrl} title={book.title} size="L" className="w-full" />
          ))}
        </div>
        <span aria-hidden className="from-primary via-primary/80 absolute inset-0 -z-10 bg-linear-to-t to-transparent" />
        <p className="font-display text-4xl leading-snug font-black">{fa.shop.home.title}</p>
        <p className="mt-2 text-lg">{fa.shop.home.description}</p>
      </div>
    </main>
  );
}

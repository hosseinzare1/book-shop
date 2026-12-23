'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BookCover } from '@/components/shared/book-cover';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { AddToCart } from '@/features/cart/add-to-cart';
import { formatMoney, formatNumber, toPersianDigits } from '@/lib/format';
import { fa } from '@/messages/fa';
import { bookQuery, useCategories } from './queries';

const LOW_STOCK = 5;

export function BookDetail({ bookId }: { bookId: string }) {
  const t = fa.shop.book;
  const { data: book, error, refetch } = useQuery(bookQuery(bookId));
  const categories = useCategories();

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!book) return <LoadingState />;

  const { available } = book.stock;
  const facts: [string, ReactNode][] = [
    [t.publisher, book.publisher && <bdi>{book.publisher}</bdi>],
    // No thousands separator in a year.
    [t.publishedYear, book.publishedYear && toPersianDigits(String(book.publishedYear))],
    [t.pages, book.pages && formatNumber(book.pages)],
    [t.isbn, <bdi key="isbn">{book.isbn}</bdi>],
  ];

  return (
    <article className="grid gap-6 md:grid-cols-[16rem_1fr] md:gap-10">
      <BookCover url={book.coverUrl} className="mx-auto aspect-2/3 h-auto w-48 md:w-full" />
      <div className="min-w-0 space-y-5">
        <header className="space-y-2">
          <h1 dir="ltr" className="text-end text-2xl font-bold">{book.title}</h1>
          <p dir="ltr" className="text-muted-foreground text-end">{book.authors.join(', ')}</p>
          <ul className="flex flex-wrap gap-2">
            {book.categories.map((slug) => (
              <li key={slug}>
                <Badge asChild variant="secondary">
                  <Link href={`/books?category=${slug}`}>
                    {categories.data?.find((category) => category.slug === slug)?.name ?? slug}
                  </Link>
                </Badge>
              </li>
            ))}
          </ul>
        </header>

        <div className="bg-card space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xl font-bold">{formatMoney(book.price)}</p>
            <p className="text-muted-foreground text-sm">
              {available === 0 ? t.outOfStock : available <= LOW_STOCK ? t.lowStock(formatNumber(available)) : t.available}
            </p>
          </div>
          <AddToCart bookId={book.id} available={available} />
        </div>

        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ),
          )}
        </dl>

        {book.description && (
          <section className="space-y-2">
            <h2 className="font-bold">{t.description}</h2>
            <p dir="auto" className="text-sm leading-7 whitespace-pre-line">{book.description}</p>
          </section>
        )}
      </div>
    </article>
  );
}

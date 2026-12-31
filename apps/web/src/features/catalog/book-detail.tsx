'use client';

import { useQuery } from '@tanstack/react-query';
import { BookText, Building2, CalendarDays, ChevronLeft, CircleCheck, CircleX, Hash, Truck, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { BookCover } from '@/components/shared/book-cover';
import { ErrorState } from '@/components/shared/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AddToCart } from '@/features/cart/add-to-cart';
import { formatMoney, formatNumber, toPersianDigits } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { BookShelf } from './book-shelf';
import { categoryStyle } from './category-style';
import { bookQuery, useCategories } from './queries';

const LOW_STOCK = 5;
const t = fa.shop.book;

export function BookDetail({ bookId }: { bookId: string }) {
  const { data: book, error, refetch } = useQuery(bookQuery(bookId));
  const categories = useCategories();

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!book) return <BookDetailSkeleton />;

  const { available } = book.stock;
  const [author] = book.authors;
  const [category] = book.categories;
  const facts: [LucideIcon, string, ReactNode][] = [
    [Building2, t.publisher, book.publisher && <bdi>{book.publisher}</bdi>],
    // No thousands separator in a year.
    [CalendarDays, t.publishedYear, book.publishedYear && toPersianDigits(String(book.publishedYear))],
    [BookText, t.pages, book.pages && formatNumber(book.pages)],
    [Hash, t.isbn, <bdi key="isbn">{book.isbn}</bdi>],
  ];

  return (
    <article className="space-y-12">
      <div className="space-y-4">
        <nav aria-label={t.breadcrumb} className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-sm">
          <Link href="/books" className="hover:text-foreground shrink-0 hover:underline">{fa.shop.catalog.title}</Link>
          <ChevronLeft className="size-4 shrink-0" aria-hidden />
          <bdi className="truncate">{book.title}</bdi>
        </nav>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className={cn('relative isolate flex items-center justify-center overflow-hidden rounded-[2rem] p-10 lg:sticky lg:top-24 lg:h-[min(40rem,calc(100dvh-7.5rem))]', categoryStyle(category).color)}>
            <span aria-hidden className="absolute -z-10 aspect-square w-4/5 rounded-full bg-white/35" />
            <BookCover url={book.coverUrl} title={book.title} size="L" className="shadow-cover-lifted w-52 -rotate-3 md:w-72" />
          </div>

          <div className="min-w-0 space-y-4">
            <div className="bg-card flex flex-col gap-6 rounded-[2rem] p-6 md:p-10">
              <header className="space-y-3">
                <ul className="flex flex-wrap gap-2">
                  {book.categories.map((slug) => (
                    <li key={slug}>
                      <Badge asChild variant="secondary" className="px-3 py-1 text-sm">
                        <Link href={`/books?category=${slug}`}>
                          {categories.data?.find((item) => item.slug === slug)?.name ?? slug}
                        </Link>
                      </Badge>
                    </li>
                  ))}
                </ul>
                <h1 dir="auto" className="text-page-start font-display text-3xl leading-tight font-black md:text-5xl">{book.title}</h1>
                <p dir="auto" className="text-page-start text-muted-foreground text-lg">{book.authors.join(', ')}</p>
              </header>

              <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                {facts.map(
                  ([Icon, label, value]) =>
                    value && (
                      <div key={label} className="bg-background min-w-0 rounded-2xl p-4">
                        <Icon className="text-primary mb-2 size-5" aria-hidden />
                        <dt className="text-muted-foreground text-xs">{label}</dt>
                        <dd className="mt-0.5 text-sm font-bold break-words">{value}</dd>
                      </div>
                    ),
                )}
              </dl>

              <div className="border-primary/20 bg-primary/5 space-y-5 rounded-3xl border p-5 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-display text-3xl font-black">{formatMoney(book.price)}</p>
                  <p className={cn('flex items-center gap-1.5 text-sm font-bold', available === 0 ? 'text-destructive' : 'text-success')}>
                    {available === 0 ? <CircleX className="size-5" aria-hidden /> : <CircleCheck className="size-5" aria-hidden />}
                    {available === 0 ? t.outOfStock : available <= LOW_STOCK ? t.lowStock(formatNumber(available)) : t.available}
                  </p>
                </div>
                <AddToCart bookId={book.id} available={available} />
                <p className="text-muted-foreground flex items-center gap-2 text-sm">
                  <Truck className="size-5" aria-hidden />
                  {fa.shop.home.benefits[0]!.title}
                </p>
              </div>
            </div>
            {book.description && <Description text={book.description} />}
          </div>
        </div>
      </div>

      {author && <BookShelf title={t.sameAuthor} params={{ author }} exclude={book.id} allHref={`/books?q=${encodeURIComponent(author)}`} />}
      {category && (
        <BookShelf title={t.similar} params={{ category, inStock: true }} exclude={book.id} allHref={`/books?category=${category}`} />
      )}
    </article>
  );
}

/** Open Library has descriptions of one line and of a hundred. A long one starts folded. */
function Description({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const isLong = text.length > 600 || text.split('\n').length > 8;
  return (
    <section className="bg-card rounded-[2rem] p-6 md:p-10">
      <h2 className="font-display mb-3 text-2xl font-extrabold">{t.description}</h2>
      <p dir="auto" className={cn('text-base leading-8 whitespace-pre-line', isLong && !open && 'line-clamp-6')}>{text}</p>
      {isLong && (
        <Button variant="secondary" className="mt-4" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? t.showLess : t.showMore}
        </Button>
      )}
    </section>
  );
}

function BookDetailSkeleton() {
  return (
    <div role="status" className="grid min-h-[200dvh] content-start gap-4 pt-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <span className="sr-only">{fa.common.table.loading}</span>
      <Skeleton className="h-96 rounded-[2rem] lg:h-[min(40rem,calc(100dvh-7.5rem))]" />
      <Skeleton className="h-96 rounded-[2rem] lg:h-[40rem]" />
    </div>
  );
}

'use client';

import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useId, useRef, useState } from 'react';
import { ErrorState } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import type { ListBooksParams } from '@/lib/api/books';
import { fa } from '@/messages/fa';
import { BookCard, BookCardSkeleton } from './book-grid';
import { useBooks } from './queries';

export const SHELF_SIZE = 12;
const t = fa.shop.home;

type BookShelfProps = {
  title: string;
  params: ListBooksParams;
  allHref: string;
  /** The book of this page, which its own shelf must not repeat. */
  exclude?: string;
  /** Only books that were sold. The shelf stays hidden until there are some. */
  soldOnly?: boolean;
};

/** One row of books: swiped on phones, moved with the arrows on larger screens. */
export function BookShelf({ title, params, allHref, exclude, soldOnly }: BookShelfProps) {
  const headingId = useId();
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const books = useBooks({ ...params, limit: SHELF_SIZE });

  const items = books.data?.items.filter((book) => book.id !== exclude && (!soldOnly || book.soldCount > 0));

  if (items?.length === 0 || (soldOnly && !items)) return null;

  // In a right-to-left page `scrollLeft` runs from 0 to a negative number.
  function readEdges({ scrollLeft, clientWidth, scrollWidth }: HTMLElement) {
    const position = Math.abs(scrollLeft);
    setEdges({ start: position < 8, end: position + clientWidth > scrollWidth - 8 });
  }
  function move(pages: 1 | -1) {
    const element = list.current;
    element?.scrollBy({ left: -pages * element.clientWidth * 0.85, behavior: 'smooth' });
  }

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-4 flex items-center gap-2">
        <h2 id={headingId} className="font-display text-2xl font-extrabold md:text-3xl md:text-4xl">{title}</h2>
        <Button asChild variant="link" className="ms-auto px-2">
          <Link href={allHref}>
            {t.seeAll}
            <span className="sr-only">: {title}</span>
            <ArrowLeft aria-hidden />
          </Link>
        </Button>
        <div className="hidden gap-2 md:flex">
          <Button variant="outline" size="icon" className="rounded-full" aria-label={t.previousBooks} disabled={edges.start} onClick={() => move(-1)}>
            <ChevronRight aria-hidden />
          </Button>
          <Button variant="outline" size="icon" className="rounded-full" aria-label={t.nextBooks} disabled={edges.end} onClick={() => move(1)}>
            <ChevronLeft aria-hidden />
          </Button>
        </div>
      </div>

      {books.error && !books.data ? (
        <ErrorState error={books.error} onRetry={() => void books.refetch()} />
      ) : (
        // The padding leaves room for the shadows, which the scrolling row would cut off.
        <ul
          ref={list}
          onScroll={(event) => readEdges(event.currentTarget)}
          className="shelf-scroll -mx-4 flex scroll-px-4 gap-3 px-4 pb-6 md:gap-4"
        >
          {(items ?? Array.from({ length: 6 }, () => null)).map((book, index) => (
            <li key={book?.id ?? index} className="w-44 shrink-0 snap-start sm:w-56">
              {book ? <BookCard book={book} /> : <BookCardSkeleton />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import Link from 'next/link';
import { BookCover } from '@/components/shared/book-cover';
import { Skeleton } from '@/components/ui/skeleton';
import { QuickAdd } from '@/features/cart/add-to-cart';
import type { Book } from '@/lib/api/types';
import { formatMoney, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { categoryStyle } from './category-style';

const LOW_STOCK = 5;
const fullWidth = 'grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5';

export function BookGrid({ books, className = fullWidth }: { books: Book[]; className?: string }) {
  return (
    <ul className={className}>
      {books.map((book) => (
        <li key={book.id}>
          <BookCard book={book} />
        </li>
      ))}
    </ul>
  );
}

export function BookGridSkeleton({ count, className = fullWidth }: { count: number; className?: string }) {
  return (
    <div role="status">
      <span className="sr-only">{fa.common.table.loading}</span>
      <div className={className} aria-hidden>
        {Array.from({ length: count }, (_, index) => <BookCardSkeleton key={index} />)}
      </div>
    </div>
  );
}

export function BookCard({ book }: { book: Book }) {
  const { available } = book.stock;
  const badge = !book.inStock
    ? { text: fa.shop.book.outOfStock, color: 'bg-foreground text-background' }
    : available <= LOW_STOCK && { text: fa.shop.book.lowStock(formatNumber(available)), color: 'bg-card' };

  return (
    <article className="group bg-card @container relative flex h-full flex-col rounded-3xl p-2 transition-shadow duration-200 hover:shadow-xl hover:shadow-black/8">
      <Link
        href={`/books/${book.id}`}
        prefetch={false}
        className="focus-visible:ring-ring flex flex-1 flex-col rounded-2xl outline-none focus-visible:ring-2"
      >
        <span className={cn('relative flex aspect-square items-center justify-center overflow-hidden rounded-2xl', categoryStyle(book.categories[0]).color)}>
          <BookCover
            url={book.coverUrl}
            title={book.title}
            size="L"
            className="group-hover:shadow-cover-lifted w-[56%] transition duration-300 group-hover:-translate-y-1 group-hover:scale-105 group-hover:-rotate-2"
          />
          {badge && <span className={cn('absolute start-2 top-2 rounded-full px-2.5 py-0.5 text-xs font-semibold', badge.color)}>{badge.text}</span>}
        </span>
        <span className="flex flex-1 flex-col px-2 pt-3">
          {/* `-mr-3 pr-3`: Chrome draws the "…" of a shortened English title to the right of the line. */}
          <h3 dir="auto" className="text-page-start -mr-3 line-clamp-2 pr-3 leading-snug font-bold">{book.title}</h3>
          <span dir="auto" className="text-page-start text-muted-foreground mt-0.5 -mr-3 line-clamp-1 pr-3 text-sm">{book.authors.join(', ')}</span>
          <span className="mt-auto pt-3 pb-2 text-base font-extrabold whitespace-nowrap">{formatMoney(book.price)}</span>
        </span>
      </Link>
      {/* On the lower corner of the square cover. It cannot be inside the link. */}
      <span className="absolute end-4 top-[calc(100cqw-3.75rem)]">
        <QuickAdd bookId={book.id} title={book.title} available={available} />
      </span>
    </article>
  );
}

export function BookCardSkeleton() {
  return (
    <div className="bg-card rounded-3xl p-2">
      <Skeleton className="aspect-square w-full rounded-2xl" />
      <div className="px-2">
        <Skeleton className="mt-4 h-5 w-4/5" />
        <Skeleton className="mt-2 h-4 w-1/2" />
        <Skeleton className="my-4 h-6 w-2/5" />
      </div>
    </div>
  );
}

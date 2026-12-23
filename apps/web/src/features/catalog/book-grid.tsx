import Link from 'next/link';
import { BookCover } from '@/components/shared/book-cover';
import { Badge } from '@/components/ui/badge';
import type { Book } from '@/lib/api/types';
import { formatMoney } from '@/lib/format';
import { fa } from '@/messages/fa';
import { mediumCover } from './cover-url';

export function BookGrid({ books }: { books: Book[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {books.map((book) => (
        <li key={book.id}>
          <BookCard book={book} />
        </li>
      ))}
    </ul>
  );
}

function BookCard({ book }: { book: Book }) {
  return (
    <Link
      href={`/books/${book.id}`}
      prefetch={false}
      className="bg-card focus-visible:ring-ring flex h-full flex-col gap-2 rounded-lg border p-3 transition-shadow outline-none hover:shadow-md focus-visible:ring-2"
    >
      <BookCover url={mediumCover(book.coverUrl)} className="aspect-2/3 h-auto w-full" />
      <h3 dir="ltr" className="line-clamp-2 text-sm font-semibold">{book.title}</h3>
      <p dir="ltr" className="text-muted-foreground line-clamp-1 text-xs">{book.authors.join(', ')}</p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1 text-sm">
        <span className="font-medium">{formatMoney(book.price)}</span>
        {!book.inStock && <Badge variant="secondary">{fa.shop.book.outOfStock}</Badge>}
      </div>
    </Link>
  );
}

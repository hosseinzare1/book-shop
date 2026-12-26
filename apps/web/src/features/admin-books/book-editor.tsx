'use client';

import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { fa } from '@/messages/fa';
import { AdjustStockButton } from './adjust-stock-dialog';
import { BookForm } from './book-form';
import { DeleteBookButton } from './delete-book-button';
import { useBook } from './queries';

export function BookEditor({ bookId }: { bookId: string }) {
  const book = useBook(bookId);

  if (book.isPending) return <LoadingState />;
  if (book.error || !book.data) return <ErrorState error={book.error} onRetry={() => void book.refetch()} />;

  return (
    <>
      <PageHeader
        title={fa.adminBooks.editBook}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdjustStockButton book={book.data} />
            <DeleteBookButton book={book.data} />
          </div>
        }
      />
      <BookForm book={book.data} />
    </>
  );
}

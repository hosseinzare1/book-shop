'use client';

import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { fa } from '@/messages/fa';
import { BookForm } from './book-form';
import { DeleteBookButton } from './delete-book-button';
import { useBook } from './queries';

export function BookEditor({ bookId }: { bookId: string }) {
  const book = useBook(bookId);

  if (book.isPending) return <LoadingState />;
  if (book.error || !book.data) return <ErrorState error={book.error} onRetry={() => void book.refetch()} />;

  return (
    <>
      <PageHeader title={fa.adminBooks.editBook} actions={<DeleteBookButton book={book.data} />} />
      <BookForm book={book.data} />
    </>
  );
}

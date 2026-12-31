'use client';

import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { fa } from '@/messages/fa';
import { AdjustStockButton } from './adjust-stock-dialog';
import { BookForm } from './book-form';
import { DeleteBookButton } from './delete-book-button';
import { useBook } from './queries';

const back = { href: '/admin/books', label: fa.adminBooks.back };

export function BookEditor({ bookId }: { bookId: string }) {
  const { data: book, error, refetch } = useBook(bookId);

  // With a book on screen, a failed reload in the background must not throw away the admin's changes.
  if (!book) {
    return (
      <>
        <PageHeader title={fa.adminBooks.editBook} back={back} />
        <Section>{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />}</Section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={fa.adminBooks.editBook}
        back={back}
        actions={
          <div className="flex flex-wrap gap-2">
            <AdjustStockButton book={book} size="default" />
            <DeleteBookButton book={book} />
          </div>
        }
      />
      <BookForm book={book} />
    </>
  );
}

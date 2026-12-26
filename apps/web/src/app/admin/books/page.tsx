import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { BooksList } from '@/features/admin-books/books-list';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminBooks.title };

export default async function AdminBooksPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminBooks.title} description={fa.adminBooks.description} />
      <BooksList />
    </>
  );
}

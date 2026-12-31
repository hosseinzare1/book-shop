import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { BookForm } from '@/features/admin-books/book-form';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminBooks.newBook };

export default async function NewBookPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminBooks.newBook} back={{ href: '/admin/books', label: fa.adminBooks.back }} />
      <BookForm />
    </>
  );
}

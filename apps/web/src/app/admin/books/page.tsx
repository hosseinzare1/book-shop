import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { BooksList } from '@/features/admin-books/books-list';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminBooks.title };

export default async function AdminBooksPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader
        title={fa.adminBooks.title}
        description={fa.adminBooks.description}
        actions={
          <Button asChild>
            <Link href="/admin/books/new">{fa.adminBooks.newBook}</Link>
          </Button>
        }
      />
      <BooksList />
    </>
  );
}

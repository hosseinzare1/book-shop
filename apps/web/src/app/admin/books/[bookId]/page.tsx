import type { Metadata } from 'next';
import { BookEditor } from '@/features/admin-books/book-editor';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminBooks.editBook };

export default async function EditBookPage({ params }: { params: Promise<{ bookId: string }> }) {
  await requireAdmin();
  return <BookEditor bookId={(await params).bookId} />;
}

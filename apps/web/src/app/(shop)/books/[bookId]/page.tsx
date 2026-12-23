import type { Metadata } from 'next';
import { BookDetail } from '@/features/catalog/book-detail';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.shop.book.pageTitle };

export default async function BookPage({ params }: { params: Promise<{ bookId: string }> }) {
  return <BookDetail bookId={(await params).bookId} />;
}

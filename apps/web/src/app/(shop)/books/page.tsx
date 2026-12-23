import type { Metadata } from 'next';
import { Catalog } from '@/features/catalog/catalog';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.shop.catalog.title };

export default function BooksPage() {
  return <Catalog />;
}

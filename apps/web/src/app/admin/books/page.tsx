import type { Metadata } from 'next';
import { PlaceholderSection } from '@/components/admin/placeholder-section';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.adminBooks.title };

/** Placeholder: Parisa builds this section in Track P (P1–P3). */
export default function AdminBooksPage() {
  return <PlaceholderSection title={fa.adminBooks.title} description={fa.adminBooks.description} />;
}

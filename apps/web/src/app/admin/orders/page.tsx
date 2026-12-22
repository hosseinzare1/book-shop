import type { Metadata } from 'next';
import { PlaceholderSection } from '@/components/admin/placeholder-section';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.adminOrders.title };

/** Placeholder: Parisa builds this section in Track P (P4–P5). */
export default function AdminOrdersPage() {
  return <PlaceholderSection title={fa.adminOrders.title} description={fa.adminOrders.description} />;
}

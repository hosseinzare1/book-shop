import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { OrdersList } from '@/features/admin-orders/orders-list';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminOrders.title };

export default async function AdminOrdersPage() {
  await requireAdmin();
  return (
    <>
      <PageHeader title={fa.adminOrders.title} description={fa.adminOrders.description} />
      <OrdersList />
    </>
  );
}

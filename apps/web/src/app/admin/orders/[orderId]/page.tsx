import type { Metadata } from 'next';
import { OrderDetail } from '@/features/admin-orders/order-detail';
import { fa } from '@/messages/fa';
import { requireAdmin } from '@/server/auth/session';

export const metadata: Metadata = { title: fa.adminOrders.detailTitle };

export default async function AdminOrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  await requireAdmin();
  return <OrderDetail orderId={(await params).orderId} />;
}

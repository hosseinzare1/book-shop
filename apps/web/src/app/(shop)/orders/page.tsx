import type { Metadata } from 'next';
import { PageHeader } from '@/components/shared/page-header';
import { MyOrdersList } from '@/features/account-orders/my-orders-list';
import { fa } from '@/messages/fa';

export const metadata: Metadata = { title: fa.account.orders.title };

export default function MyOrdersPage() {
  return (
    <>
      <PageHeader title={fa.account.orders.title} />
      <MyOrdersList />
    </>
  );
}

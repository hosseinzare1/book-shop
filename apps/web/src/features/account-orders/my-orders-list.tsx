'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DataTable, type Column } from '@/components/shared/data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import type { OrderSummary } from '@/lib/api/types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { useMyOrders } from './queries';

const t = fa.account.orders;
const PAGE_SIZE = 10;

const columns: Column<OrderSummary>[] = [
  {
    id: 'id',
    header: t.columns.id,
    cell: (order) => (
      <Link href={`/orders/${order.id}`} className="font-medium hover:underline">
        <bdi dir="ltr">{order.id.slice(0, 8)}</bdi>
      </Link>
    ),
  },
  { id: 'createdAt', header: t.columns.date, cell: (order) => formatDateTime(order.createdAt) },
  { id: 'itemCount', header: t.columns.items, cell: (order) => formatNumber(order.itemCount) },
  { id: 'total', header: t.columns.total, cell: (order) => formatMoney(order.total) },
  { id: 'status', header: t.columns.status, cell: (order) => <StatusBadge type="order" status={order.status} /> },
];

export function MyOrdersList() {
  const router = useRouter();
  const { page, setParams } = useListParams();
  const orders = useMyOrders({ page, limit: PAGE_SIZE });

  return (
    <DataTable
      columns={columns}
      query={orders}
      getRowId={(order) => order.id}
      onPageChange={(next) => setParams({ page: next })}
      onRowClick={(order) => router.push(`/orders/${order.id}`)}
      emptyMessage={t.empty}
    />
  );
}

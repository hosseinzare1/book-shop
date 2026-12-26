'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import type { OrderStatus, OrderSummary } from '@/lib/api/types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';
import { useAdminOrders } from './queries';

const t = fa.adminOrders;
const PAGE_SIZE = 20;
const statuses = Object.keys(fa.statuses.order) as OrderStatus[];
const statusOptions = statuses.map((status) => ({ value: status, label: fa.statuses.order[status].label }));

export function OrdersList() {
  const router = useRouter();
  const { page, get, setParams } = useListParams();
  const status = statuses.find((value) => value === get('status'));

  const orders = useAdminOrders({ status, page, limit: PAGE_SIZE });

  const columns: Column<OrderSummary>[] = [
    {
      id: 'id',
      header: t.columns.id,
      cell: (order) => (
        <Link href={`/admin/orders/${order.id}`} className="font-medium hover:underline">
          <bdi dir="ltr">{order.id.slice(0, 8)}</bdi>
        </Link>
      ),
    },
    { id: 'createdAt', header: t.columns.date, cell: (order) => formatDateTime(order.createdAt) },
    { id: 'customerEmail', header: t.columns.customer, cell: (order) => <bdi>{order.customerEmail}</bdi> },
    { id: 'itemCount', header: t.columns.items, cell: (order) => formatNumber(order.itemCount) },
    { id: 'total', header: t.columns.total, cell: (order) => formatMoney(order.total) },
    {
      id: 'status',
      header: t.columns.status,
      cell: (order) => <StatusBadge type="order" status={order.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <FilterSelect
        label={t.filterStatus}
        value={status ?? ''}
        onChange={(value) => setParams({ status: value })}
        options={statusOptions}
      />
      <DataTable
        columns={columns}
        query={orders}
        getRowId={(order) => order.id}
        onPageChange={(next) => setParams({ page: next })}
        onRowClick={(order) => router.push(`/admin/orders/${order.id}`)}
        emptyMessage={t.empty}
      />
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { DataTable, type Column } from '@/components/shared/data-table';
import { SearchInput } from '@/components/shared/search-input';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import type { OrderStatus, OrderSummary } from '@/lib/api/types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { useAdminOrders, useOrderStats } from './queries';

const t = fa.adminOrders;
const PAGE_SIZE = 20;
const statuses = Object.keys(fa.statuses.order) as OrderStatus[];

export function OrdersList() {
  const router = useRouter();
  const { page, get, setParams } = useListParams();
  const q = get('q');
  const status = statuses.find((value) => value === get('status'));

  const orders = useAdminOrders({ q: q || undefined, status, page, limit: PAGE_SIZE });
  // Only for the numbers in the tabs. Without them the page still works.
  const counts = useOrderStats().data?.byStatus ?? [];

  const columns: Column<OrderSummary>[] = [
    {
      id: 'id',
      header: t.columns.id,
      cell: (order) => (
        <Link href={`/admin/orders/${order.id}`} className="font-bold hover:underline">
          <bdi dir="ltr">{order.id.slice(0, 8)}</bdi>
        </Link>
      ),
    },
    { id: 'createdAt', header: t.columns.date, cell: (order) => formatDateTime(order.createdAt) },
    { id: 'customerEmail', header: t.columns.customer, className: 'min-w-48 whitespace-normal break-all', cell: (order) => <bdi>{order.customerEmail}</bdi> },
    { id: 'itemCount', header: t.columns.items, className: 'hidden xl:table-cell', cell: (order) => formatNumber(order.itemCount) },
    { id: 'total', header: t.columns.total, cell: (order) => formatMoney(order.total) },
    {
      id: 'status',
      header: t.columns.status,
      cell: (order) => <StatusBadge type="order" status={order.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <SearchInput value={q} onChange={(value) => setParams({ q: value })} placeholder={t.searchPlaceholder} />
      <div role="group" aria-label={t.filterStatus} className="shelf-scroll -mx-4 flex gap-2 px-4 lg:mx-0 lg:flex-wrap lg:px-0">
        {[undefined, ...statuses].map((value) => {
          const active = value === status;
          const count = counts.find((item) => item.status === value)?.count;
          return (
            <Button
              key={value ?? 'all'}
              size="sm"
              variant={active ? 'default' : 'ghost'}
              aria-pressed={active}
              className={cn('h-10 shrink-0 rounded-full', !active && 'bg-card')}
              onClick={() => setParams({ status: value ?? '' })}
            >
              {value ? fa.statuses.order[value].label : fa.common.filters.all}{' '}
              {count !== undefined && <span className="text-xs opacity-75">{formatNumber(count)}</span>}
            </Button>
          );
        })}
      </div>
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

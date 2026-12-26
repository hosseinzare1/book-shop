'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { DataTable, type Column } from '@/components/shared/data-table';
import { StatusBadge } from '@/components/shared/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import { listMyNotifications } from '@/lib/api/notifications';
import type { Notification } from '@/lib/api/types';
import { formatDateTime } from '@/lib/format';
import { fa } from '@/messages/fa';

const t = fa.account.notifications;
const PAGE_SIZE = 10;

const columns: Column<Notification>[] = [
  {
    id: 'message',
    header: t.columns.message,
    cell: ({ eventType, orderId }) => {
      const label = fa.notifications.events[eventType];
      if (!orderId) return label;
      return (
        <Link href={`/orders/${orderId}`} className="font-medium hover:underline">
          {label} <bdi dir="ltr">{orderId.slice(0, 8)}</bdi>
        </Link>
      );
    },
  },
  { id: 'channel', header: t.columns.channel, cell: ({ channel }) => fa.notifications.channels[channel] },
  { id: 'date', header: t.columns.date, cell: ({ sentAt, createdAt }) => formatDateTime(sentAt ?? createdAt) },
  { id: 'status', header: t.columns.status, cell: ({ status }) => <StatusBadge type="notification" status={status} /> },
];

export function MyNotificationsList() {
  const { page, setParams } = useListParams();
  const params = { page, limit: PAGE_SIZE };
  const notifications = useQuery({
    queryKey: ['my-notifications', params],
    queryFn: () => listMyNotifications(params),
    placeholderData: keepPreviousData,
  });

  return (
    <DataTable
      columns={columns}
      query={notifications}
      getRowId={(notification) => notification.id}
      onPageChange={(next) => setParams({ page: next })}
      emptyMessage={t.empty}
    />
  );
}

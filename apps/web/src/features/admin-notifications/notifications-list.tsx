'use client';

import Link from 'next/link';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FilterSelect } from '@/components/shared/filter-select';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import type { Notification, NotificationChannel, NotificationEvent, NotificationStatus } from '@/lib/api/types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { useNotifications, useResendNotification } from './queries';

const t = fa.adminNotifications;
const { channels, events } = fa.notifications;
const PAGE_SIZE = 20;

const statusValues = Object.keys(fa.statuses.notification) as NotificationStatus[];
const channelValues = Object.keys(channels) as NotificationChannel[];
const eventValues = Object.keys(events) as NotificationEvent[];
const statusOptions = statusValues.map((value) => ({ value, label: fa.statuses.notification[value].label }));
const channelOptions = channelValues.map((value) => ({ value, label: channels[value] }));
const eventOptions = eventValues.map((value) => ({ value, label: events[value] }));

export function NotificationsList() {
  const { page, get, setParams } = useListParams();
  const status = statusValues.find((value) => value === get('status'));
  const channel = channelValues.find((value) => value === get('channel'));
  const eventType = eventValues.find((value) => value === get('event'));

  const resend = useResendNotification();
  const notifications = useNotifications({ status, channel, eventType, page, limit: PAGE_SIZE }, resend.submittedAt);

  const columns: Column<Notification>[] = [
    { id: 'createdAt', header: t.columns.date, cell: ({ createdAt }) => formatDateTime(createdAt) },
    {
      id: 'event',
      header: t.columns.event,
      cell: ({ eventType: event, orderId }) =>
        orderId ? (
          <Link href={`/admin/orders/${orderId}`} className="font-medium hover:underline">
            {events[event]} <bdi dir="ltr">{orderId.slice(0, 8)}</bdi>
          </Link>
        ) : (
          events[event]
        ),
    },
    { id: 'channel', header: t.columns.channel, cell: (row) => channels[row.channel] },
    {
      id: 'recipient',
      header: t.columns.recipient,
      // Wraps on a laptop, so the button stays on screen. The minimum keeps it readable on a phone.
      className: 'min-w-44 whitespace-normal break-all',
      cell: ({ recipient }) => <bdi dir="ltr">{recipient}</bdi>,
    },
    { id: 'attempts', header: t.columns.attempts, cell: ({ attempts }) => formatNumber(attempts) },
    { id: 'status', header: t.columns.status, cell: (row) => <StatusBadge type="notification" status={row.status} /> },
    {
      id: 'error',
      header: t.columns.error,
      className: 'min-w-36 whitespace-normal',
      // Technical English text of the mail server. An admin needs it to find the cause.
      cell: ({ error }) => (error ? <bdi dir="ltr" className="text-muted-foreground text-xs">{error}</bdi> : fa.common.noValue),
    },
    {
      id: 'actions',
      header: fa.common.table.actions,
      cell: ({ id, status: current }) =>
        current === 'FAILED' && (
          <Button
            variant="outline"
            size="sm"
            disabled={resend.isPending}
            onClick={() =>
              resend.mutate(id, {
                onSuccess: () => toast.success(t.resendStarted),
                onError: (error) => toast.error(getErrorMessage(error)),
              })
            }
          >
            {t.resend}
          </Button>
        ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <FilterSelect
          label={t.filterStatus}
          value={status ?? ''}
          onChange={(value) => setParams({ status: value })}
          options={statusOptions}
        />
        <FilterSelect
          label={t.filterChannel}
          value={channel ?? ''}
          onChange={(value) => setParams({ channel: value })}
          options={channelOptions}
        />
        <FilterSelect
          label={t.filterEvent}
          value={eventType ?? ''}
          onChange={(value) => setParams({ event: value })}
          options={eventOptions}
        />
      </div>
      <DataTable
        columns={columns}
        // Dim the rows for a new page or filter, not every 3 seconds.
        query={{ ...notifications, isFetching: notifications.isPlaceholderData }}
        getRowId={(notification) => notification.id}
        onPageChange={(next) => setParams({ page: next })}
        emptyMessage={t.empty}
      />
    </div>
  );
}

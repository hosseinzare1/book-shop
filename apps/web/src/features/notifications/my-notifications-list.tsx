'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Bell, Mail, MessageSquareText } from 'lucide-react';
import Link from 'next/link';
import { PagedList } from '@/components/shared/paged-list';
import { EmptyState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { useListParams } from '@/hooks/use-list-params';
import { listMyNotifications } from '@/lib/api/notifications';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const t = fa.account.notifications;
const PAGE_SIZE = 10;

export function MyNotificationsList() {
  const { page, setParams } = useListParams();
  const params = { page, limit: PAGE_SIZE };
  const notifications = useQuery({
    queryKey: ['my-notifications', params],
    queryFn: () => listMyNotifications(params),
    placeholderData: keepPreviousData,
  });

  return (
    <PagedList
      label={t.title}
      query={notifications}
      getId={(notification) => notification.id}
      onPageChange={(next) => setParams({ page: next })}
      empty={
        <div className="bg-card rounded-3xl py-6">
          <EmptyState message={t.empty} icon={Bell} />
        </div>
      }
      renderItem={({ eventType, orderId, channel, sentAt, createdAt, status }) => {
        const Icon = channel === 'sms' ? MessageSquareText : Mail;
        const label = fa.notifications.events[eventType];
        return (
          <div className="flex items-center gap-4 p-4">
            <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-2xl', channel === 'sms' ? 'bg-mint' : 'bg-sky')}>
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              {orderId ? (
                <Link
                  href={`/orders/${orderId}`}
                  className="focus-visible:after:ring-ring font-bold outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-2"
                >
                  {label} <bdi dir="ltr">{orderId.slice(0, 8)}</bdi>
                </Link>
              ) : (
                <p className="font-bold">{label}</p>
              )}
              <p className="text-muted-foreground text-sm">
                {fa.notifications.channels[channel]} · {formatDateTime(sentAt ?? createdAt)}
              </p>
            </div>
            <StatusBadge type="notification" status={status} />
          </div>
        );
      }}
    />
  );
}

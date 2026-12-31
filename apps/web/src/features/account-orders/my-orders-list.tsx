'use client';

import { ChevronLeft, Package } from 'lucide-react';
import Link from 'next/link';
import { PagedList } from '@/components/shared/paged-list';
import { EmptyState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { statusColor } from './status-color';
import { useMyOrders } from './queries';

const t = fa.account.orders;
const PAGE_SIZE = 10;

export function MyOrdersList() {
  const { page, setParams } = useListParams();
  const orders = useMyOrders({ page, limit: PAGE_SIZE });

  return (
    <PagedList
      label={t.title}
      query={orders}
      getId={(order) => order.id}
      onPageChange={(next) => setParams({ page: next })}
      empty={
        <div className="bg-card rounded-3xl py-6">
          <EmptyState
            message={t.empty}
            icon={Package}
            action={<Button asChild size="lg"><Link href="/books">{fa.shop.cart.browse}</Link></Button>}
          />
        </div>
      }
      renderItem={(order) => (
        <div className="flex items-center gap-4 p-4 md:p-5">
          <span className={cn('flex size-14 shrink-0 items-center justify-center rounded-2xl', statusColor(order.status))}>
            <Package className="size-6" aria-hidden />
          </span>
          <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[1fr_auto_auto] sm:items-center">
            <div>
              <p className="font-bold">
                {t.columns.id}{' '}
                {/* The link covers the whole card. */}
                <Link
                  href={`/orders/${order.id}`}
                  className="focus-visible:after:ring-ring outline-none after:absolute after:inset-0 after:rounded-3xl focus-visible:after:ring-2"
                >
                  <bdi dir="ltr">{order.id.slice(0, 8)}</bdi>
                </Link>
              </p>
              <p className="text-muted-foreground text-sm">
                {formatDateTime(order.createdAt)} · {fa.shop.home.bookCount(formatNumber(order.itemCount))}
              </p>
            </div>
            <span className="font-extrabold">{formatMoney(order.total)}</span>
            <span className="sm:min-w-28 sm:text-end"><StatusBadge type="order" status={order.status} /></span>
          </div>
          <ChevronLeft className="text-muted-foreground size-5 shrink-0" aria-hidden />
        </div>
      )}
    />
  );
}

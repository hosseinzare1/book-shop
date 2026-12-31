'use client';

import { Banknote, CircleX, PackageCheck, PackageOpen, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { BookCover } from '@/components/shared/book-cover';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { EmptyState, ErrorState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { StockLevel } from '@/features/admin-books/stock-level';
import { useBooks } from '@/features/admin-books/queries';
import { useAdminOrders, useOrderStats } from '@/features/admin-orders/queries';
import type { Book, OrderStatus } from '@/lib/api/types';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { SalesChart } from './sales-chart';

const t = fa.adminDashboard;
const periods = [7, 14, 30];

export function Dashboard() {
  const [days, setDays] = useState(14);
  const { data: stats, error, refetch, isPlaceholderData } = useOrderStats(days);
  const count = (status: OrderStatus) => stats?.byStatus.find((item) => item.status === status)?.count ?? 0;
  const period = t.salesHint(formatNumber(days));

  return (
    <>
      <PageHeader
        title={t.title}
        description={t.description}
        actions={
          <div role="group" aria-label={t.period} className="bg-card flex rounded-full p-1">
            {periods.map((value) => (
              <Button
                key={value}
                size="sm"
                variant={value === days ? 'default' : 'ghost'}
                aria-pressed={value === days}
                className="rounded-full"
                onClick={() => setDays(value)}
              >
                {t.days(formatNumber(value))}
              </Button>
            ))}
          </div>
        }
      />

      {error && !stats ? (
        <Section><ErrorState error={error} onRetry={() => void refetch()} /></Section>
      ) : !stats ? (
        <StatsSkeleton />
      ) : (
        <div aria-busy={isPlaceholderData} className={cn('space-y-4 transition-opacity', isPlaceholderData && 'opacity-60')}>
          <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
            <StatCard icon={Banknote} label={t.sales} value={formatMoney(stats.sales)} hint={period} color="bg-primary text-primary-foreground" />
            <StatCard icon={PackageCheck} label={t.orders} value={formatNumber(stats.orderCount)} hint={period} color="bg-mint" />
            <StatCard
              icon={PackageOpen}
              label={t.toShip}
              value={formatNumber(count('CONFIRMED'))}
              hint={t.toShipHint}
              color="bg-sun"
              href="/admin/orders?status=CONFIRMED"
            />
            <StatCard
              icon={CircleX}
              label={t.failed}
              value={formatNumber(count('PAYMENT_FAILED'))}
              hint={t.failedHint}
              color="bg-coral"
              href="/admin/orders?status=PAYMENT_FAILED"
            />
          </div>
          <Section title={t.chart}>
            <SalesChart stats={stats} />
          </Section>
        </div>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[1.4fr_1fr_1fr]">
        <LatestOrders />
        <BookList title={t.lowStock} href="/admin/books?sort=stock_asc" sort="stock_asc" meta={(book) => <StockLevel available={book.stock.available} />} />
        <BookList
          title={t.bestSellers}
          href="/admin/books?sort=bestselling"
          sort="bestselling"
          empty={t.noBestSellers}
          only={(book) => book.soldCount > 0}
          meta={(book) => <span className="text-sm font-bold">{t.sold(formatNumber(book.soldCount))}</span>}
        />
      </div>
    </>
  );
}

type StatCardProps = { icon: LucideIcon; label: string; value: string; hint: string; color: string; href?: string };

function StatCard({ icon: Icon, label, value, hint, color, href }: StatCardProps) {
  const content = (
    <>
      <span className="flex items-center justify-between gap-2 text-sm font-semibold">
        {label}
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/30"><Icon className="size-5" aria-hidden /></span>
      </span>
      <span className="font-display mt-auto text-xl font-black md:text-3xl">{value}</span>
      <span className="text-xs">{hint}</span>
    </>
  );
  const className = cn('flex min-h-36 flex-col gap-1 rounded-3xl p-4 md:min-h-40 md:p-5', color);
  return href ? (
    <Link href={href} className={cn(className, 'focus-visible:ring-ring transition-transform outline-none hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-offset-2')}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function StatsSkeleton() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">{fa.common.table.loading}</span>
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        {[1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-36 rounded-3xl md:h-40" />)}
      </div>
      <Skeleton className="h-96 rounded-3xl" />
    </div>
  );
}

const SeeAll = ({ href, of }: { href: string; of: string }) => (
  <Button asChild variant="link" size="sm" className="px-0">
    <Link href={href}>
      {t.seeAll}
      <span className="sr-only">: {of}</span>
    </Link>
  </Button>
);

function LatestOrders() {
  const { data, error, refetch } = useAdminOrders({ page: 1, limit: 6 });
  return (
    <Section title={t.latestOrders} actions={<SeeAll href="/admin/orders" of={t.latestOrders} />}>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <RowsSkeleton />
      ) : data.items.length === 0 ? (
        <EmptyState message={fa.adminOrders.empty} />
      ) : (
        <ul className="divide-y">
          {data.items.map((order) => (
            <li key={order.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0 flex-1">
                <Link href={`/admin/orders/${order.id}`} className="block truncate text-sm font-bold hover:underline">
                  <bdi>{order.customerEmail}</bdi>
                </Link>
                <p className="text-muted-foreground text-xs">{formatDateTime(order.createdAt)}</p>
              </div>
              <div className="space-y-1 text-end">
                <p className="text-sm font-bold whitespace-nowrap">{formatMoney(order.total)}</p>
                <StatusBadge type="order" status={order.status} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

type BookListProps = {
  title: string;
  href: string;
  sort: 'stock_asc' | 'bestselling';
  meta: (book: Book) => ReactNode;
  only?: (book: Book) => boolean;
  empty?: string;
};

function BookList({ title, href, sort, meta, only = () => true, empty }: BookListProps) {
  const { data, error, refetch } = useBooks({ sort, page: 1, limit: 6 });
  const books = data?.items.filter(only);
  return (
    <Section title={title} actions={<SeeAll href={href} of={title} />}>
      {error && !data ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : !books ? (
        <RowsSkeleton />
      ) : books.length === 0 ? (
        <EmptyState message={empty} />
      ) : (
        <ul className="divide-y">
          {books.map((book) => (
            <li key={book.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <BookCover url={book.coverUrl} title={book.title} className="w-8" />
              <Link href={`/admin/books/${book.id}`} className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug font-bold hover:underline">
                <bdi>{book.title}</bdi>
              </Link>
              <span className="shrink-0">{meta(book)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function RowsSkeleton() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">{fa.common.table.loading}</span>
      {[1, 2, 3, 4, 5].map((key) => <Skeleton key={key} className="h-11" />)}
    </div>
  );
}

'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { AddressLines } from '@/components/shared/address-lines';
import { OrderProgress } from '@/components/shared/order-progress';
import { OrderTimeline } from '@/components/shared/order-timeline';
import { Section } from '@/components/shared/section';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { OrderedBooks } from '@/features/catalog/ordered-books';
import { formatDateTime } from '@/lib/format';
import { ApiError, getErrorMessage } from '@/lib/problem';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { CancelOrderButton } from './cancel-order-button';
import { PayAgainForm } from './pay-again-form';
import { useMyOrder, usePayOrder } from './queries';
import { statusColor } from './status-color';

const t = fa.account.order;

/** 404: no such order, or it belongs to someone else. 422: the id in the address is not a UUID. */
const isNotFound = (error: unknown) => error instanceof ApiError && [404, 422].includes(error.status);

export function MyOrder({ orderId, userId }: { orderId: string; userId: string }) {
  const { data: order, error, refetch } = useMyOrder(orderId);
  const pay = usePayOrder(orderId);

  // The API lets an admin read every order. This page is only for one's own.
  if (isNotFound(error) || (order && order.userId !== userId)) return <OrderNotFound />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!order) return <LoadingState />;

  // Shown here and not in the form, because the form disappears when the order can no longer be paid.
  const payError = order.status !== 'CONFIRMED' && order.status !== 'CANCELLED' ? pay.error : null;

  return (
    <>
      <header className={cn('relative isolate overflow-hidden rounded-[2rem] p-5 md:p-8', statusColor(order.status))}>
        <span aria-hidden className="absolute -end-16 -top-24 -z-10 size-64 rounded-full bg-white/30" />
        <Link href="/orders" className="mb-2 inline-flex min-h-8 items-center gap-1 text-sm font-semibold hover:underline">
          <ChevronRight className="size-4" aria-hidden />
          {t.back}
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <h1 className="font-display text-3xl font-black md:text-4xl">{t.title}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <span className="bg-card inline-flex rounded-full"><StatusBadge type="order" status={order.status} /></span>
              {formatDateTime(order.createdAt)}
            </p>
            <bdi dir="ltr" className="block text-xs break-all">{order.id}</bdi>
          </div>
          <CancelOrderButton order={order} disabled={pay.isPending} />
        </div>
      </header>

      {payError && (
        <p role="alert" className="border-destructive/40 bg-destructive/5 text-destructive rounded-2xl border p-4 text-sm font-semibold">
          {getErrorMessage(payError)}
        </p>
      )}

      {order.status === 'PAYMENT_FAILED' && <PayAgainForm total={order.total} pay={pay} />}
      {['CONFIRMED', 'SHIPPED', 'DELIVERED'].includes(order.status) && (
        <Section>
          <OrderProgress status={order.status} />
        </Section>
      )}

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_20rem]">
        <Section title={t.items}>
          <OrderedBooks order={order} />
        </Section>
        <div className="space-y-4">
          <Section title={fa.orders.timeline}>
            <OrderTimeline history={order.statusHistory} />
          </Section>
          <Section title={t.paymentStatus}>
            {order.payment.status ? <StatusBadge type="payment" status={order.payment.status} /> : fa.common.noValue}
          </Section>
          <Section title={t.address}>
            <p className="text-sm leading-7">
              <AddressLines address={order.shippingAddress} />
            </p>
          </Section>
        </div>
      </div>
    </>
  );
}

function OrderNotFound() {
  return (
    <div className="bg-card rounded-3xl py-6">
      <h1 className="sr-only">{t.title}</h1>
      <EmptyState message={t.notFound} action={<Button asChild><Link href="/orders">{t.back}</Link></Button>} />
    </div>
  );
}

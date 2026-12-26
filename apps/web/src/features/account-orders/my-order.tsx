'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { AddressLines } from '@/components/shared/address-lines';
import { OrderTimeline } from '@/components/shared/order-timeline';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { ApiError, getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import { CancelOrderButton } from './cancel-order-button';
import { PayAgainForm } from './pay-again-form';
import { useMyOrder, usePayOrder } from './queries';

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
      <PageHeader title={t.title} actions={<CancelOrderButton order={order} disabled={pay.isPending} />} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <StatusBadge type="order" status={order.status} />
        <span className="text-muted-foreground">{formatDateTime(order.createdAt)}</span>
        <bdi dir="ltr" className="text-muted-foreground text-xs break-all">{order.id}</bdi>
      </div>

      {payError && (
        <p role="alert" className="border-destructive/40 bg-destructive/5 text-destructive rounded-md border p-3 text-sm font-medium">
          {getErrorMessage(payError)}
        </p>
      )}

      <div className="grid items-start gap-6 md:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {order.status === 'PAYMENT_FAILED' && <PayAgainForm total={order.total} pay={pay} />}
          <Section title={t.items}>
            <ul className="divide-y text-sm">
              {order.items.map((item) => (
                <li key={item.bookId} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <Link href={`/books/${item.bookId}`} className="hover:underline">
                      <bdi>{item.title}</bdi>
                    </Link>{' '}
                    × {formatNumber(item.quantity)}
                  </span>
                  <span className="shrink-0">{formatMoney(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-2 border-t pt-3 font-bold">
              <span>{fa.shop.cart.total}</span>
              <span>{formatMoney(order.total)}</span>
            </p>
          </Section>
        </div>
        <div className="space-y-6">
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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-card space-y-3 rounded-lg border p-4">
      <h2 className="font-bold">{title}</h2>
      {children}
    </section>
  );
}

function OrderNotFound() {
  return (
    <div className="pb-8 text-center">
      <h1 className="sr-only">{t.title}</h1>
      <EmptyState message={t.notFound} />
      <Button asChild>
        <Link href="/orders">{t.back}</Link>
      </Button>
    </div>
  );
}

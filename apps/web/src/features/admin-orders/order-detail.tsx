'use client';

import { AddressLines } from '@/components/shared/address-lines';
import { OrderProgress } from '@/components/shared/order-progress';
import { OrderTimeline } from '@/components/shared/order-timeline';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { OrderedBooks } from '@/features/catalog/ordered-books';
import { formatDateTime, toPersianDigits } from '@/lib/format';
import { fa } from '@/messages/fa';
import { OrderActions } from './order-actions';
import { useOrder } from './queries';

const t = fa.adminOrders;
const back = { href: '/admin/orders', label: t.back };

export function OrderDetail({ orderId }: { orderId: string }) {
  const { data, error, refetch } = useOrder(orderId);

  if (error || !data) {
    return (
      <>
        <PageHeader title={t.detailTitle} back={back} />
        <Section>{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />}</Section>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.detailTitle} description={data.id} back={back} actions={<OrderActions order={data} />} />

      <Section>
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge type="order" status={data.status} />
          <span className="text-muted-foreground text-sm">{formatDateTime(data.createdAt)}</span>
        </div>
        <OrderProgress status={data.status} />
      </Section>

      <div className="grid items-start gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <Section title={t.items}>
            <OrderedBooks order={data} booksPath="/admin/books" />
          </Section>
          <Section title={fa.orders.timeline}>
            <OrderTimeline history={data.statusHistory} />
          </Section>
        </div>
        <div className="space-y-4">
          <Section title={t.customer}>
            <div className="space-y-1 text-sm break-words">
              <p className="font-bold"><bdi>{data.customerName}</bdi></p>
              <p><bdi>{data.customerEmail}</bdi></p>
              {data.customerPhone && <p><bdi dir="ltr">{toPersianDigits(data.customerPhone)}</bdi></p>}
            </div>
          </Section>
          <Section title={t.address}>
            <p className="text-sm leading-7">
              <AddressLines address={data.shippingAddress} />
            </p>
          </Section>
          <Section title={t.payment}>
            {data.payment.status ? <StatusBadge type="payment" status={data.payment.status} /> : fa.common.noValue}
          </Section>
        </div>
      </div>
    </>
  );
}

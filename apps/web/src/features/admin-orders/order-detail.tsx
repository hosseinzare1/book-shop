'use client';

import { AddressLines } from '@/components/shared/address-lines';
import { OrderTimeline } from '@/components/shared/order-timeline';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { formatDateTime, formatMoney, formatNumber, toPersianDigits } from '@/lib/format';
import { fa } from '@/messages/fa';
import { OrderActions } from './order-actions';
import { useOrder } from './queries';

const t = fa.adminOrders;

export function OrderDetail({ orderId }: { orderId: string }) {
  const { data, error, refetch } = useOrder(orderId);

  if (error || !data) {
    return (
      <>
        <PageHeader title={t.detailTitle} />
        <Section>{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />}</Section>
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.detailTitle} description={data.id} actions={<OrderActions order={data} />} />

      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge type="order" status={data.status} />
        <span className="text-muted-foreground text-sm">{formatDateTime(data.createdAt)}</span>
      </div>

      <Section title={t.items}>
        <ul className="divide-y border-y text-sm">
          {data.items.map((item) => (
            <li key={item.bookId} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-6">
              {/* The span keeps an English title at the start of the row. */}
              <span>
                <bdi>{item.title}</bdi>
              </span>
              <span>
                {t.quantity}: {formatNumber(item.quantity)}
              </span>
              <span>
                {t.unitPrice}: {formatMoney(item.unitPrice)}
              </span>
              <span>
                {t.lineTotal}: {formatMoney(item.lineTotal)}
              </span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-2 font-bold">
          <span>{t.columns.total}</span>
          <span>{formatMoney(data.total)}</span>
        </p>
      </Section>

      <Section>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted-foreground">{t.customer}</dt>
          <dd className="min-w-0 break-words">
            <bdi>{data.customerName}</bdi>
            <br />
            <bdi>{data.customerEmail}</bdi>
            {data.customerPhone && (
              <>
                <br />
                <bdi dir="ltr">{toPersianDigits(data.customerPhone)}</bdi>
              </>
            )}
          </dd>
          <dt className="text-muted-foreground">{t.address}</dt>
          <dd>
            <AddressLines address={data.shippingAddress} />
          </dd>
          <dt className="text-muted-foreground">{t.payment}</dt>
          <dd>
            {data.payment.status ? <StatusBadge type="payment" status={data.payment.status} /> : fa.common.noValue}
          </dd>
        </dl>
      </Section>

      <Section title={fa.orders.timeline}>
        <OrderTimeline history={data.statusHistory} />
      </Section>
    </>
  );
}

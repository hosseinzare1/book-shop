'use client';

import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { formatDateTime, formatMoney, formatNumber, toPersianDigits } from '@/lib/format';
import { fa } from '@/messages/fa';
import { OrderActions } from './order-actions';
import { useOrder } from './queries';

const t = fa.adminOrders;

export function OrderDetail({ orderId }: { orderId: string }) {
  const order = useOrder(orderId);

  if (order.isPending) return <LoadingState />;
  if (order.error || !order.data) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;

  const data = order.data;
  const { recipientName, province, city, line1, line2, postalCode, phone } = data.shippingAddress;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.detailTitle}
        description={data.id}
        actions={<OrderActions order={data} />}
      />

      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge type="order" status={data.status} />
        <span className="text-muted-foreground text-sm">{formatDateTime(data.createdAt)}</span>
      </div>

      <section className="space-y-2">
        <h2 className="font-bold">{t.items}</h2>
        <ul className="divide-y border-y text-sm">
          {data.items.map((item) => (
            <li key={item.bookId} className="grid gap-1 py-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-center sm:gap-6">
              <bdi>{item.title}</bdi>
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
      </section>

      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t.customer}</dt>
        <dd>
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
          <bdi>{recipientName}</bdi>
          <br />
          {[province, city, line1, line2].filter(Boolean).join('، ')}
          <br />
          <bdi>{toPersianDigits(postalCode)}</bdi> · <bdi dir="ltr">{toPersianDigits(phone)}</bdi>
        </dd>
        <dt className="text-muted-foreground">{t.payment}</dt>
        <dd>
          {data.payment.status ? (
            <StatusBadge type="payment" status={data.payment.status} />
          ) : (
            fa.common.noValue
          )}
        </dd>
      </dl>

      <section className="space-y-3">
        <h2 className="font-bold">{t.timeline}</h2>
        <ol className="space-y-3 border-s ps-4">
          {data.statusHistory.map((change) => (
            <li key={`${change.at}-${change.toStatus}`} className="space-y-1 text-sm">
              <StatusBadge type="order" status={change.toStatus} />
              <p className="text-muted-foreground">{formatDateTime(change.at)}</p>
              {change.reason && (
                <p>
                  {t.reason}: <bdi>{t.reasons[change.reason] ?? change.reason}</bdi>
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

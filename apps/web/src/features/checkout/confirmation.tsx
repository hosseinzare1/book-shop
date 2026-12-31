'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { AddressLines } from '@/components/shared/address-lines';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { getOrder } from '@/lib/api/orders';
import { formatDateTime, formatMoney, formatNumber } from '@/lib/format';
import { fa } from '@/messages/fa';

const t = fa.shop.confirmation;

export function Confirmation({ orderId }: { orderId: string }) {
  const { data: order, error, refetch } = useQuery({ queryKey: ['order', orderId], queryFn: () => getOrder(orderId) });

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!order) return <LoadingState />;

  const confirmed = order.status === 'CONFIRMED';

  return (
    <div className="bg-card mx-auto max-w-2xl space-y-6 rounded-3xl border p-6 md:p-8">
      <header className="space-y-2 text-center">
        {confirmed && <CircleCheck className="mx-auto size-10 text-success" aria-hidden />}
        <h1 className="font-display text-3xl font-extrabold md:text-4xl">{confirmed ? t.title : t.otherTitle}</h1>
        {confirmed && (
          <p className="text-muted-foreground text-sm">
            {t.emailSent} <bdi>{order.customerEmail}</bdi>
          </p>
        )}
      </header>

      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        <dt className="text-muted-foreground">{t.orderNumber}</dt>
        <dd className="min-w-0 break-all"><bdi>{order.id}</bdi></dd>
        <dt className="text-muted-foreground">{t.date}</dt>
        <dd>{formatDateTime(order.createdAt)}</dd>
        <dt className="text-muted-foreground">{t.status}</dt>
        <dd><StatusBadge type="order" status={order.status} /></dd>
        <dt className="text-muted-foreground">{t.address}</dt>
        <dd>
          <AddressLines address={order.shippingAddress} />
        </dd>
      </dl>

      <section className="space-y-2">
        <h2 className="font-bold">{t.items}</h2>
        <ul className="divide-y border-y text-sm">
          {order.items.map((item) => (
            <li key={item.bookId} className="flex justify-between gap-3 py-2">
              <span>
                <bdi>{item.title}</bdi> × {formatNumber(item.quantity)}
              </span>
              <span className="shrink-0">{formatMoney(item.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-2 font-bold">
          <span>{fa.shop.cart.total}</span>
          <span>{formatMoney(order.total)}</span>
        </p>
      </section>

      <div className="grid gap-2 sm:grid-cols-2">
        <Button asChild>
          <Link href={`/orders/${order.id}`}>{t.track}</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/books">{t.continue}</Link>
        </Button>
      </div>
    </div>
  );
}

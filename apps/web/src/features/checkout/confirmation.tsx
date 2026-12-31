'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Clock3 } from 'lucide-react';
import Link from 'next/link';
import { AddressLines } from '@/components/shared/address-lines';
import { OrderProgress } from '@/components/shared/order-progress';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { OrderedBooks } from '@/features/catalog/ordered-books';
import { getOrder } from '@/lib/api/orders';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const t = fa.shop.confirmation;

export function Confirmation({ orderId }: { orderId: string }) {
  const { data: order, error, refetch } = useQuery({ queryKey: ['order', orderId], queryFn: () => getOrder(orderId) });

  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!order) return <LoadingState />;

  const confirmed = order.status === 'CONFIRMED';
  const Icon = confirmed ? CircleCheck : Clock3;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <header className={cn('relative isolate overflow-hidden rounded-[2rem] p-6 text-center md:p-12', confirmed ? 'bg-mint' : 'bg-sun')}>
        <span aria-hidden className="absolute -start-20 -top-24 -z-10 size-72 rounded-full bg-white/35" />
        <span aria-hidden className="absolute -end-16 -bottom-32 -z-10 size-72 rounded-full bg-white/35" />
        <Icon className="mx-auto mb-4 size-16" strokeWidth={1.75} aria-hidden />
        <h1 className="font-display text-3xl font-black md:text-5xl">{confirmed ? t.title : t.otherTitle}</h1>
        {confirmed && (
          <p className="mt-3">
            {t.emailSent} <bdi className="font-bold">{order.customerEmail}</bdi>
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button asChild size="lg">
            <Link href={`/orders/${order.id}`}>{t.track}</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="border-transparent">
            <Link href="/books">{t.continue}</Link>
          </Button>
        </div>
      </header>

      {confirmed && (
        <Section>
          <OrderProgress status={order.status} />
        </Section>
      )}

      <div className="grid items-start gap-4 md:grid-cols-[3fr_2fr]">
        <Section title={t.items}>
          <OrderedBooks order={order} />
        </Section>
        <Section title={t.orderDetails}>
          <dl className="space-y-3 text-sm">
            <Detail label={t.status}><StatusBadge type="order" status={order.status} /></Detail>
            <Detail label={t.date}>{formatDateTime(order.createdAt)}</Detail>
            <Detail label={t.orderNumber}><bdi className="break-all">{order.id}</bdi></Detail>
            <Detail label={t.address}><AddressLines address={order.shippingAddress} /></Detail>
          </dl>
        </Section>
      </div>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 leading-7 font-medium">{children}</dd>
    </div>
  );
}

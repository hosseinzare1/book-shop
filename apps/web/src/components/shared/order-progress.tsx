import { Check, PackageCheck, ReceiptText, Truck } from 'lucide-react';
import type { OrderStatus } from '@/lib/api/types';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

const steps = [
  { status: 'CONFIRMED', Icon: ReceiptText, label: fa.orders.progress.confirmed },
  { status: 'SHIPPED', Icon: Truck, label: fa.orders.progress.shipped },
  { status: 'DELIVERED', Icon: PackageCheck, label: fa.orders.progress.delivered },
] as const;

/** How far a paid order has come. Shows nothing for an order that was not paid or was cancelled. */
export function OrderProgress({ status }: { status: OrderStatus }) {
  const reached = steps.findIndex((step) => step.status === status);
  if (reached < 0) return null;
  return (
    <ol className="flex">
      {steps.map(({ Icon, label }, index) => {
        const done = index <= reached;
        return (
          <li
            key={label}
            aria-current={index === reached ? 'step' : undefined}
            className="relative flex flex-1 flex-col items-center gap-2 text-center text-sm"
          >
            {index > 0 && (
              <span aria-hidden className={cn('absolute start-[-50%] top-5.5 h-1 w-full', done ? 'bg-primary' : 'bg-border')} />
            )}
            <span
              className={cn(
                'relative z-10 flex size-12 items-center justify-center rounded-full',
                done ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
              )}
            >
              {index < reached ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
            </span>
            <span className={cn(done ? 'font-bold' : 'text-muted-foreground')}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

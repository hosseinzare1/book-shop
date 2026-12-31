import { CircleCheck, CircleX, TriangleAlert } from 'lucide-react';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const LOW_STOCK = 5;

/** Copies that can be sold, with a sign for "few" and "none". */
export function StockLevel({ available }: { available: number }) {
  const [Icon, color] =
    available === 0
      ? [CircleX, 'bg-destructive/10 text-destructive']
      : available <= LOW_STOCK
        ? [TriangleAlert, 'bg-highlight/35 text-highlight-foreground']
        : [CircleCheck, 'bg-success/12 text-success'];
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold', color)}>
      <Icon className="size-3.5" aria-hidden />
      {formatNumber(available)}
    </span>
  );
}

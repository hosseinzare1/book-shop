import type { Order } from '@/lib/api/types';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { StatusBadge } from './status-badge';

const t = fa.orders;

/** Every status the order has had, with the time and the reason. The last one is the current status. */
export function OrderTimeline({ history }: { history: Order['statusHistory'] }) {
  return (
    <ol>
      {history.map((change, index) => {
        const isLast = index === history.length - 1;
        return (
          <li key={`${change.at}-${change.toStatus}`} className="relative flex gap-4 pb-5 text-sm last:pb-0">
            {!isLast && <span aria-hidden className="bg-border absolute start-[0.4375rem] top-4 bottom-[-0.25rem] w-0.5" />}
            <span
              aria-hidden
              className={cn('mt-1.5 size-4 shrink-0 rounded-full border-4', isLast ? 'border-primary/25 bg-primary' : 'border-card bg-input')}
            />
            <div className="space-y-1">
              <StatusBadge type="order" status={change.toStatus} />
              <p className="text-muted-foreground">{formatDateTime(change.at)}</p>
              {change.reason && (
                <p>
                  {t.reason}: <bdi>{t.reasons[change.reason] ?? change.reason}</bdi>
                </p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

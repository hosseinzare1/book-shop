import type { Order } from '@/lib/api/types';
import { formatDateTime } from '@/lib/format';
import { fa } from '@/messages/fa';
import { StatusBadge } from './status-badge';

const t = fa.orders;

/** Every status the order has had, with the time and the reason. */
export function OrderTimeline({ history }: { history: Order['statusHistory'] }) {
  return (
    <ol className="space-y-3 border-s ps-4">
      {history.map((change) => (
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
  );
}

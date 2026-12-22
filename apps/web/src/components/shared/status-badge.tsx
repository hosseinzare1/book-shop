import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import type { Tone } from '@/messages/fa/status';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-secondary text-secondary-foreground',
  info: 'bg-sky-100 text-sky-900',
  success: 'bg-emerald-100 text-emerald-900',
  warning: 'bg-amber-100 text-amber-900',
  danger: 'bg-red-100 text-red-900',
};

type Statuses = typeof fa.statuses;
type StatusBadgeProps = { [K in keyof Statuses]: { type: K; status: keyof Statuses[K] } }[keyof Statuses];

/** <StatusBadge type="order" status={order.status} />. Labels: messages/fa/status.ts */
export function StatusBadge({ type, status }: StatusBadgeProps) {
  const { label, tone } = (fa.statuses[type] as Record<string, { label: string; tone: Tone }>)[status] ?? {
    label: String(status),
    tone: 'neutral' as const,
  };
  return <Badge className={cn('border-transparent', toneClasses[tone])}>{label}</Badge>;
}

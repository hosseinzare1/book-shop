import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import type { Tone } from '@/messages/fa/status';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-secondary text-secondary-foreground',
  info: 'bg-primary/10 text-primary',
  success: 'bg-success/12 text-success',
  warning: 'bg-highlight/35 text-highlight-foreground',
  danger: 'bg-destructive/10 text-destructive',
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

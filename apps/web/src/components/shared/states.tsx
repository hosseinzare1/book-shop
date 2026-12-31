import { CircleAlert, Inbox, LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/problem';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';

type StateProps = { icon: LucideIcon; iconClass?: string; color?: string; children: ReactNode; role: 'status' | 'alert' };

function State({ icon: Icon, iconClass, color = 'bg-secondary', children, role }: StateProps) {
  return (
    <div role={role} className="flex flex-col items-center gap-4 px-4 py-12 text-center">
      <span className={cn('flex size-16 items-center justify-center rounded-2xl', color)}>
        <Icon className={cn('size-7', iconClass)} aria-hidden />
      </span>
      {children}
    </div>
  );
}

export function LoadingState() {
  return (
    <State role="status" icon={LoaderCircle} iconClass="animate-spin">
      <p className="text-muted-foreground text-sm">{fa.common.table.loading}</p>
    </State>
  );
}

/** `action`: the next step, e.g. a link to the books. */
export function EmptyState({ message = fa.common.table.empty, icon = Inbox, action }: { message?: string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <State role="status" icon={icon} color="bg-lilac">
      <p className="font-semibold">{message}</p>
      {action}
    </State>
  );
}

/** Shows the Persian message of an API error, with a retry button. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <State role="alert" icon={CircleAlert} color="bg-destructive/10" iconClass="text-destructive">
      <p className="font-semibold">{getErrorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          {fa.common.actions.retry}
        </Button>
      )}
    </State>
  );
}

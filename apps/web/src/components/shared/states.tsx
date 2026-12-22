import { CircleAlert, Inbox, LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { getErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';

function State({ icon, children, role }: { icon: ReactNode; children: ReactNode; role: 'status' | 'alert' }) {
  return (
    <div role={role} className="text-muted-foreground flex flex-col items-center gap-3 px-4 py-12 text-center text-sm">
      {icon}
      {children}
    </div>
  );
}

export function LoadingState() {
  return (
    <State role="status" icon={<LoaderCircle className="size-6 animate-spin" aria-hidden />}>
      <p>{fa.common.table.loading}</p>
    </State>
  );
}

export function EmptyState({ message = fa.common.table.empty }: { message?: string }) {
  return (
    <State role="status" icon={<Inbox className="size-6" aria-hidden />}>
      <p>{message}</p>
    </State>
  );
}

/** Shows the Persian message of an API error, with a retry button. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <State role="alert" icon={<CircleAlert className="text-destructive size-6" aria-hidden />}>
      <p>{getErrorMessage(error)}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {fa.common.actions.retry}
        </Button>
      )}
    </State>
  );
}

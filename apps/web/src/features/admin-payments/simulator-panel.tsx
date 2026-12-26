'use client';

import { toast } from 'sonner';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import type { Simulation } from '@/lib/api/types';
import { formatDateTime, formatNumber } from '@/lib/format';
import { getErrorMessage } from '@/lib/problem';
import { cn } from '@/lib/utils';
import { fa } from '@/messages/fa';
import { useSimulation, useUpdateSimulation } from './queries';
import { SimulationForm, toPercent } from './simulation-form';

const t = fa.adminPayments;

export function SimulatorPanel() {
  const { data: simulation, error, refetch } = useSimulation();
  const update = useUpdateSimulation();

  // With data on screen, a failed reload in the background must not throw away the admin's changes.
  if (!simulation) {
    return <Section>{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <LoadingState />}</Section>;
  }

  // Sends no numbers, so the API sets them to 0. A long delay would break payments in the normal mode too.
  const backToNormal = () =>
    update.mutate(
      { mode: 'normal' },
      {
        onSuccess: () => toast.success(t.savedNormal),
        onError: (failure) => toast.error(getErrorMessage(failure)),
      },
    );

  return (
    <div className="max-w-2xl space-y-6">
      <CurrentMode simulation={simulation} isPending={update.isPending} onBackToNormal={backToNormal} />
      {/* `key`: after a change, also with the button above, the form shows the saved values. */}
      <SimulationForm key={simulation.updatedAt} simulation={simulation} update={update} />
    </div>
  );
}

function CurrentMode({
  simulation,
  isPending,
  onBackToNormal,
}: {
  simulation: Simulation;
  isPending: boolean;
  onBackToNormal: () => void;
}) {
  const { mode, failureRate, latencyMs, jitterMs, updatedAt } = simulation;
  const isNormal = mode === 'normal' && latencyMs === 0 && jitterMs === 0;
  const settings = [
    mode === 'flaky' && `${t.failurePercent}: ${formatNumber(toPercent(failureRate))} ${t.percent}`,
    latencyMs > 0 && `${t.latency}: ${formatNumber(latencyMs)} ${t.ms}`,
    jitterMs > 0 && `${t.jitter}: ${formatNumber(jitterMs)} ${t.ms}`,
  ].filter(Boolean);

  return (
    <section
      aria-label={t.current}
      className={cn(
        'flex flex-wrap items-center justify-between gap-4 rounded-lg border-2 p-4',
        isNormal ? 'border-emerald-600/40 bg-emerald-50' : 'border-destructive/50 bg-destructive/5',
      )}
    >
      <div className="min-w-0 space-y-2">
        <h2 className="flex flex-wrap items-center gap-2 font-bold">
          {t.current}: <StatusBadge type="simulation" status={mode} />
        </h2>
        <p className="text-sm">{t.modes[mode]}</p>
        {settings.length > 0 && <p className="text-sm font-medium">{settings.join(' · ')}</p>}
        <p className="text-muted-foreground text-xs">
          {updatedAt ? `${t.changedAt}: ${formatDateTime(updatedAt)}` : t.neverChanged}
        </p>
      </div>
      {!isNormal && (
        <Button disabled={isPending} onClick={onBackToNormal}>
          {t.backToNormal}
        </Button>
      )}
    </section>
  );
}

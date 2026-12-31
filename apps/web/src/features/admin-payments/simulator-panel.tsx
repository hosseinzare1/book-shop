'use client';

import { CircleCheck, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Section } from '@/components/shared/section';
import { ErrorState, LoadingState } from '@/components/shared/states';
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
    <div className="space-y-4">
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

  const Icon = isNormal ? CircleCheck : TriangleAlert;

  return (
    <section
      aria-label={t.current}
      className={cn(
        'relative isolate flex flex-wrap items-center gap-5 overflow-hidden rounded-[2rem] p-6 md:gap-7 md:p-8',
        isNormal ? 'bg-mint' : 'bg-coral',
      )}
    >
      <span aria-hidden className="absolute -end-16 -top-24 -z-10 size-64 rounded-full bg-white/30" />
      <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/50 md:size-20">
        <Icon className="size-8 md:size-10" aria-hidden />
      </span>
      <div className="min-w-0 flex-1 basis-64 space-y-1">
        <p className="text-sm font-semibold">{t.current}</p>
        <h2 className="font-display text-3xl font-black md:text-4xl">{fa.statuses.simulation[mode].label}</h2>
        <p>{t.modes[mode]}</p>
        {settings.length > 0 && <p className="font-bold">{settings.join(' · ')}</p>}
        <p className="text-sm">{updatedAt ? `${t.changedAt}: ${formatDateTime(updatedAt)}` : t.neverChanged}</p>
      </div>
      {!isNormal && (
        <Button size="lg" className="bg-foreground text-background hover:bg-foreground/85" disabled={isPending} onClick={onBackToNormal}>
          {t.backToNormal}
        </Button>
      )}
    </section>
  );
}

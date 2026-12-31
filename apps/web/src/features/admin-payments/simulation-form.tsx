'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { NumberField } from '@/components/form';
import { Button } from '@/components/ui/button';
import type { Simulation, SimulationInput, SimulationMode } from '@/lib/api/types';
import { applyFieldErrors, getErrorMessage, getFieldErrorMessage } from '@/lib/problem';
import { fa } from '@/messages/fa';
import type { useUpdateSimulation } from './queries';

const t = fa.adminPayments;
const modes = Object.keys(t.modes) as SimulationMode[];

/** An empty box means 0. Same limits as `SimulationUpdate` in docs/api/openapi/payment.yaml. */
const wholeNumber = (max: number) =>
  z
    .number(getFieldErrorMessage('invalid_type'))
    .int(getFieldErrorMessage('invalid_type'))
    .min(0, getFieldErrorMessage('too_small'))
    .max(max, getFieldErrorMessage('too_large'))
    .nullable();

/** Flaky with 0 % would be the normal mode under another name. */
const flakyPercent = wholeNumber(100)
  .refine((value) => value !== null, getFieldErrorMessage('required'))
  .refine((value) => value !== 0, getFieldErrorMessage('too_small'));

const schema = z
  .object({
    mode: z.enum(modes),
    failurePercent: z.custom<number | null>(),
    latencyMs: wholeNumber(10_000),
    jitterMs: wholeNumber(5_000),
  })
  // Checked only while the field is on screen: an error in a hidden field would block the form without a word.
  .superRefine(({ mode, failurePercent }, context) => {
    if (mode !== 'flaky') return;
    for (const { message } of flakyPercent.safeParse(failurePercent).error?.issues ?? []) {
      context.addIssue({ code: 'custom', path: ['failurePercent'], message });
    }
  });

type SimulationFormValues = z.input<typeof schema>;

/** 0.29 -> 29, without the rounding errors of 0.29 * 100. */
export const toPercent = (rate: number) => Math.round(rate * 100);

function toInput({ mode, failurePercent, latencyMs, jitterMs }: SimulationFormValues): SimulationInput {
  return {
    mode,
    // Only this mode uses it.
    failureRate: mode === 'flaky' ? (failurePercent ?? 0) / 100 : 0,
    latencyMs: latencyMs ?? 0,
    jitterMs: jitterMs ?? 0,
  };
}

export function SimulationForm({
  simulation,
  update,
}: {
  simulation: Simulation;
  update: ReturnType<typeof useUpdateSimulation>;
}) {
  const form = useForm<SimulationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      mode: simulation.mode,
      failurePercent: toPercent(simulation.failureRate) || 50,
      latencyMs: simulation.latencyMs,
      jitterMs: simulation.jitterMs,
    },
  });
  const mode = useWatch({ control: form.control, name: 'mode' });

  const onSubmit = form.handleSubmit((values) =>
    update.mutate(toInput(values), {
      onSuccess: () => toast.success(t.saved),
      onError: (error) => {
        if (!applyFieldErrors(error, form, { failureRate: 'failurePercent' })) toast.error(getErrorMessage(error));
      },
    }),
  );

  return (
    <form method="post" noValidate className="bg-card space-y-6 rounded-3xl p-5 md:p-7" onSubmit={onSubmit}>
      <h2 className="font-display text-xl font-extrabold">{t.change}</h2>
      <fieldset className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <legend className="sr-only">{t.mode}</legend>
        {modes.map((value) => (
          <label
            key={value}
            className="has-checked:border-primary has-checked:bg-primary/5 hover:border-input has-focus-visible:ring-ring/50 flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-4 text-sm transition-colors has-focus-visible:ring-[3px]"
          >
            <input type="radio" value={value} className="accent-primary mt-0.5 size-5 shrink-0" {...form.register('mode')} />
            <span>
              <span className="font-bold">{fa.statuses.simulation[value].label}</span>
              <span className="text-muted-foreground block">{t.modes[value]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {mode === 'flaky' && (
        <NumberField control={form.control} name="failurePercent" label={t.failurePercent} description={t.failurePercentHint} unit={t.percent} />
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <NumberField control={form.control} name="latencyMs" label={t.latency} description={t.latencyHint} unit={t.ms} />
        <NumberField control={form.control} name="jitterMs" label={t.jitter} description={t.jitterHint} unit={t.ms} />
      </div>
      <Button type="submit" size="lg" disabled={update.isPending}>
        {t.submit}
      </Button>
    </form>
  );
}

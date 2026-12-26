import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Providers } from '@/app/providers';
import { SimulatorPanel } from '@/features/admin-payments/simulator-panel';
import type { Simulation, SimulationInput } from '@/lib/api/types';
import { fa } from '@/messages/fa';
import { fieldErrorMessages } from '@/messages/fa/errors';
import { failBackgroundReload } from './background-reload';
import { problem } from './shop-data';

const t = fa.adminPayments;
const labels = fa.statuses.simulation;

let current: Simulation;
let sent: SimulationInput[];
let refuse: (() => Response) | null;

beforeEach(() => {
  sent = [];
  refuse = null;
  current = { mode: 'normal', failureRate: 0, latencyMs: 0, jitterMs: 0, source: 'env', updatedAt: null };
  vi.stubGlobal('fetch', async (request: Request) => {
    if (request.method === 'GET') return Response.json(current);
    const input = (await request.json()) as SimulationInput;
    sent.push(input);
    if (refuse) return refuse();
    // Like the real API: a missing number becomes 0.
    current = { failureRate: 0, latencyMs: 0, jitterMs: 0, ...input, source: 'admin', updatedAt: `2026-12-22T10:00:0${sent.length}.000Z` };
    return Response.json(current);
  });
});
afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  render(<SimulatorPanel />, { wrapper: Providers });
  return within(await screen.findByRole('region', { name: t.current }));
};
const choose = (mode: keyof typeof labels) => userEvent.click(screen.getByRole('radio', { name: new RegExp(labels[mode].label) }));
const fill = async (label: string, value: string) => {
  const box = screen.getByLabelText(label);
  await userEvent.clear(box);
  if (value) await userEvent.type(box, value);
};
const submit = () => userEvent.click(screen.getByRole('button', { name: t.submit }));

it('shows the normal mode without a way back, and one line for every mode', async () => {
  const banner = await open();
  expect(banner.getByText(labels.normal.label)).toBeInTheDocument();
  expect(banner.queryByRole('button')).toBeNull();
  for (const line of Object.values(t.modes)) expect(screen.getAllByText(line).length).toBeGreaterThan(0);
});

it('switches to "always fail" and back to normal with one click', async () => {
  const banner = await open();
  await choose('always_fail');
  await submit();
  expect(await banner.findByText(labels.always_fail.label)).toBeInTheDocument();
  expect(sent[0]).toEqual({ mode: 'always_fail', failureRate: 0, latencyMs: 0, jitterMs: 0 });

  await userEvent.click(banner.getByRole('button', { name: t.backToNormal }));
  expect(await banner.findByText(labels.normal.label)).toBeInTheDocument();
  expect(sent[1]).toEqual({ mode: 'normal' });
  // The form follows.
  expect(screen.getByRole('radio', { name: new RegExp(labels.normal.label) })).toBeChecked();
});

it('asks for the failure rate only in the flaky mode, and sends it as a fraction', async () => {
  await open();
  expect(screen.queryByLabelText(t.failurePercent)).toBeNull();
  await choose('flaky');
  await fill(t.failurePercent, '۲۹');
  await fill(t.latency, '۳۰۰');
  await fill(t.jitter, '');
  await submit();
  await vi.waitFor(() => expect(sent).toEqual([{ mode: 'flaky', failureRate: 0.29, latencyMs: 300, jitterMs: 0 }]));
  expect(await screen.findByLabelText(t.failurePercent)).toHaveValue('۲۹');
});

it.each([
  [t.failurePercent, '0', 'too_small'],
  [t.failurePercent, '', 'required'],
  [t.failurePercent, '101', 'too_large'],
  [t.latency, '10001', 'too_large'],
  [t.latency, 'abc', 'invalid_type'],
  [t.jitter, '-1', 'too_small'],
  [t.jitter, '1.5', 'invalid_type'],
])('refuses %s = "%s" in Persian (%s)', async (label, value, code) => {
  await open();
  await choose('flaky');
  await fill(label, value);
  await submit();
  expect(await screen.findByText(fieldErrorMessages[code]!)).toBeInTheDocument();
  expect(sent).toEqual([]);
});

it.each(['101', 'abc', ''])('does not let the hidden failure rate "%s" block another mode', async (value) => {
  await open();
  await choose('flaky');
  await fill(t.failurePercent, value);
  await choose('down');
  await submit();
  await vi.waitFor(() => expect(sent).toEqual([{ mode: 'down', failureRate: 0, latencyMs: 0, jitterMs: 0 }]));
});

it('keeps the chosen mode when a reload in the background fails', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    await open();
    await userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) }).click(
      screen.getByRole('radio', { name: new RegExp(labels.down.label) }),
    );
    expect(await failBackgroundReload()).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('radio', { name: new RegExp(labels.down.label) })).toBeChecked();
  } finally {
    vi.useRealTimers();
  }
});

it('warns about a delay in the normal mode, because it can break payments too', async () => {
  current = { ...current, latencyMs: 3000 };
  const banner = await open();
  await userEvent.click(banner.getByRole('button', { name: t.backToNormal }));
  await vi.waitFor(() => expect(banner.queryByRole('button')).toBeNull());
  expect(screen.getByLabelText(t.latency)).toHaveValue('۰');
});

it('shows a field error of the API next to its field', async () => {
  refuse = () => problem('validation-error', 422, { errors: [{ field: 'failureRate', code: 'invalid_value', message: 'English' }] });
  await open();
  await choose('flaky');
  await submit();
  expect(await screen.findByText(fieldErrorMessages.invalid_value!)).toBeInTheDocument();
});

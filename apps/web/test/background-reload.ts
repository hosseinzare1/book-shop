import { focusManager } from '@tanstack/react-query';
import { vi } from 'vitest';
import { problem } from './shop-data';

/** Leaves the window and comes back later, while the server is down. Returns the number of failed reloads. */
export async function failBackgroundReload(): Promise<number> {
  const reload = vi.fn(async () => problem('service-unavailable', 503));
  vi.stubGlobal('fetch', reload);
  await vi.advanceTimersByTimeAsync(11_000); // older than staleTime
  focusManager.setFocused(false);
  focusManager.setFocused(true);
  await vi.advanceTimersByTimeAsync(5_000); // with the one retry
  focusManager.setFocused(undefined);
  return reload.mock.calls.length;
}

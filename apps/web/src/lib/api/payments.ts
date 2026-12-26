import { paymentApi, unwrap } from './client';
import type { Simulation, SimulationInput } from './types';

/** GET /admin/simulation */
export function getSimulation(): Promise<Simulation> {
  return unwrap(paymentApi.GET('/admin/simulation'));
}

/** PUT /admin/simulation. Works from the next payment on. A missing number becomes 0, it does not stay as it was. */
export function updateSimulation(input: SimulationInput): Promise<Simulation> {
  return unwrap(paymentApi.PUT('/admin/simulation', { body: input }));
}

import { ProblemException } from '../common/problem/problem';

const transitions = {
  PENDING: ['STOCK_RESERVED', 'REJECTED'],
  STOCK_RESERVED: ['CONFIRMED', 'PAYMENT_FAILED', 'CANCELLED'],
  PAYMENT_FAILED: ['STOCK_RESERVED', 'REJECTED', 'CANCELLED'],
  CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  DELIVERED: [],
  REJECTED: [],
  CANCELLED: [],
};
export type Status = keyof typeof transitions;
export const statuses = Object.keys(transitions) as Status[];

export function invalid(orderId: string) {
  return new ProblemException('invalid-status-transition', 'Invalid status transition', 409,
    'The order state does not allow this action.', { orderId });
}

export function guard(order: { id: string; status: string }, next: Status) {
  const allowed: string[] = transitions[order.status as Status];
  if (!allowed?.includes(next)) throw invalid(order.id);
}

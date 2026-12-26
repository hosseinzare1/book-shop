import { createOrder, getOrder, payOrder } from '@/lib/api/orders';
import type { CreateOrderInput, Order } from '@/lib/api/types';
import { ApiError } from '@/lib/problem';

/** One try to buy the cart. It is kept after a failure, so the next try cannot create a second order. */
export type Attempt = {
  key: string;
  input: CreateOrderInput;
  /** The order was saved, but its payment failed. It can be paid again. */
  orderId?: string;
  /** We do not know if the order went through. The only safe next step is to send the same attempt again. */
  uncertain?: boolean;
};

/** Decides what the next click on "pay" sends. */
export function nextAttempt(last: Attempt | null, input: CreateOrderInput): Attempt {
  if (last?.uncertain) return last;
  if (last?.orderId && sameOrder(last.input, input)) return { ...last, input };
  return { key: crypto.randomUUID(), input };
}

/** Only the card may differ. */
function sameOrder(a: CreateOrderInput, b: CreateOrderInput): boolean {
  const content = ({ items, shippingAddress }: CreateOrderInput) => JSON.stringify([items, shippingAddress]);
  return content(a) === content(b);
}

/** Returns the confirmed order. Everything else is an ApiError. */
export async function sendAttempt({ key, input, orderId }: Attempt): Promise<Order> {
  return orderId ? payOrderAgain(orderId, input.payment) : paidOrError(await createOrder(input, key));
}

/** Pays an order whose payment failed. Refused because it is no longer waiting for one? An earlier try may have worked. */
export async function payOrderAgain(orderId: string, payment: CreateOrderInput['payment']): Promise<Order> {
  try {
    return paidOrError(await payOrder(orderId, payment));
  } catch (error) {
    if (error instanceof ApiError && error.slug === 'invalid-status-transition') return paidOrError(await getOrder(orderId));
    throw error;
  }
}

function paidOrError(order: Order): Order {
  // A repeated request returns the saved order with status 200, also when that order had failed.
  switch (order.status) {
    case 'PENDING':
    case 'STOCK_RESERVED':
      throw failure('request-in-progress', 409, order);
    case 'PAYMENT_FAILED':
      throw order.payment.status === 'DECLINED'
        ? failure('payment-declined', 402, order)
        : failure('payment-unavailable', 503, order);
    case 'REJECTED':
    case 'CANCELLED': {
      const reason = order.statusHistory.at(-1)?.reason;
      if (reason === 'out_of_stock') throw failure('out-of-stock', 409, order);
      if (reason === 'book_unavailable') throw failure('book-unavailable', 409, order);
      throw failure('product-unavailable', 503, order);
    }
    default:
      return order;
  }
}

function failure(slug: string, status: number, order: Order): ApiError {
  return new ApiError(slug, status, { type: slug, title: slug, status, orderId: order.id });
}

const UNCERTAIN = ['network-error', 'service-unavailable', 'internal-error', 'request-in-progress', 'unknown'];

/** What to remember after a failed attempt. null = the next try is a new order. */
export function afterFailure(attempt: Attempt, error: unknown): Attempt | null {
  const { slug, problem } = error instanceof ApiError ? error : new ApiError('unknown', 0);
  if (UNCERTAIN.includes(slug)) return { ...attempt, uncertain: true };
  if (slug === 'payment-declined' || slug === 'payment-unavailable') {
    return { ...attempt, orderId: problem?.orderId ?? attempt.orderId, uncertain: false };
  }
  // The input was refused before anything was charged, so a saved order can still be paid.
  if (slug === 'invalid-card' || slug === 'validation-error') return { ...attempt, uncertain: false };
  return null;
}

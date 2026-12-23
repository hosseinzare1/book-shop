import { orderApi, unwrap } from './client';
import type { components } from './generated/order';
import type { CreateOrderInput, Order, OrderStatus, OrderSummary, Page } from './types';

export type ListOrdersParams = { q?: string; status?: OrderStatus; page?: number; limit?: number };

/** order.yaml describes `page` and `limit` as objects by mistake; the API takes numbers. */
type SpecNumber = Record<string, never>;

/** GET /admin/orders (newest first; the API has no sort option) */
export function adminListOrders({ page, limit, ...filters }: ListOrdersParams): Promise<Page<OrderSummary>> {
  const query = {
    ...filters,
    page: page as unknown as SpecNumber | undefined,
    limit: limit as unknown as SpecNumber | undefined,
  };
  return unwrap(orderApi.GET('/admin/orders', { params: { query } }));
}

/** GET /orders/:orderId (with items, address, payment and status history) */
export async function getOrder(orderId: string): Promise<Order> {
  return toOrder(await unwrap(orderApi.GET('/orders/{orderId}', { params: { path: { orderId } } })));
}

/** POST /orders. Sending the same key and input again returns the same order instead of a second one. */
export async function createOrder(input: CreateOrderInput, idempotencyKey: string): Promise<Order> {
  const params = { header: { 'Idempotency-Key': idempotencyKey } };
  // The generated type requires `country`, but the API has a default (IR).
  const body = input as components['schemas']['CreateOrderRequest'];
  return toOrder(await unwrap(orderApi.POST('/orders', { params, body })));
}

/** POST /orders/:orderId/pay (only while the order is PAYMENT_FAILED) */
export async function payOrder(orderId: string, payment: CreateOrderInput['payment']): Promise<Order> {
  return toOrder(
    await unwrap(orderApi.POST('/orders/{orderId}/pay', { params: { path: { orderId } }, body: { payment } })),
  );
}

/** PATCH /admin/orders/:orderId/status */
export async function adminUpdateOrderStatus(
  orderId: string,
  status: 'SHIPPED' | 'DELIVERED',
  reason?: string,
): Promise<Order> {
  return toOrder(
    await unwrap(
      orderApi.PATCH('/admin/orders/{orderId}/status', { params: { path: { orderId } }, body: { status, reason } }),
    ),
  );
}

/** POST /orders/:orderId/cancel */
export async function cancelOrder(orderId: string, reason?: string): Promise<Order> {
  return toOrder(
    await unwrap(orderApi.POST('/orders/{orderId}/cancel', { params: { path: { orderId } }, body: { reason } })),
  );
}

function toOrder(body: unknown): Order {
  return body as Order;
}

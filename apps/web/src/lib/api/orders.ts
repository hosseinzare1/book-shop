import { orderApi, unwrap } from './client';
import type { Order, OrderStatus, OrderSummary, Page } from './types';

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

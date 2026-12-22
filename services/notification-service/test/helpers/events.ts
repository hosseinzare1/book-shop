import { EventType, ShopEvent } from '../../src/events/event';
import { uuidv7 } from '../../src/ids/uuidv7';

export const USER_ID = '0193f8a2-6c1e-7d3a-9b2f-4e5d6c7b8a90';
export const ORDER_ID = '0193f8b0-1111-7aaa-8bbb-ccccdddd0001';

const EXTRA: Record<EventType, object> = {
  'user.registered': {},
  'order.confirmed': { paymentId: '0193f8c1-2222-7bbb-8ccc-ddddeeee0002' },
  'order.payment_failed': { reason: 'insufficient_funds', retryable: true },
  'order.shipped': { note: 'کد رهگیری 12345' },
  'order.delivered': {},
  'order.cancelled': { reason: 'cancelled_by_customer', cancelledBy: 'customer', refunded: true },
};

/** A valid event as the publishers send it (examples in docs/api/asyncapi.yaml). */
export function makeEvent(type: EventType, data: object = {}): ShopEvent {
  const id = uuidv7();
  const person = { email: `u-${id}@example.com`, phone: '+989121234567' };
  const base =
    type === 'user.registered'
      ? { userId: USER_ID, fullName: 'Sara Ahmadi', ...person }
      : {
          orderId: ORDER_ID,
          userId: USER_ID,
          status: type.slice(6).toUpperCase(),
          customer: { name: 'Sara Ahmadi', ...person },
          items: [{ bookId: USER_ID, title: 'Dune', quantity: 2, unitPrice: { amountMinor: 4500000, currency: 'IRR' } }],
          total: { amountMinor: 9000000, currency: 'IRR' },
        };
  return {
    id,
    type,
    source: type === 'user.registered' ? 'user-service' : 'order-service',
    time: '2026-12-08T21:05:12.456Z',
    correlationId: `req-${id}`,
    data: { ...base, ...EXTRA[type], ...data },
  } as unknown as ShopEvent;
}

export const toBuffer = (value: unknown) => Buffer.from(JSON.stringify(value));

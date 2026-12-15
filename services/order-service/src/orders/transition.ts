import { Role } from '../common/auth/auth.decorators';
import { uuidv7 } from '../events/uuidv7';
import { Order } from '../generated/prisma/client';
import { Tx } from '../prisma/prisma.service';
import { guard, invalid, Status } from './state';
import { detail, line, money, Snapshot } from './view';

type Change = {
  reason?: string;
  cancelledBy?: Role;
  payment?: Partial<Pick<Order, 'paymentAttempts' | 'paymentId' | 'paymentStatus' | 'paymentFailureCode'>>;
};

function eventData(order: Snapshot, change: Change) {
  switch (order.status) {
    case 'CONFIRMED': return { paymentId: order.paymentId };
    case 'PAYMENT_FAILED': return { reason: change.reason, retryable: true };
    case 'CANCELLED': return { reason: change.reason, cancelledBy: change.cancelledBy, refunded: order.paymentStatus === 'REFUNDED' };
    case 'SHIPPED': return { note: change.reason ?? null };
    case 'DELIVERED': return {};
  }
}

// The conditional update, history and event either all commit or all roll back.
export async function transition(tx: Tx, order: Snapshot, status: Status, correlationId: string, change: Change = {}) {
  guard(order, status);
  const { id, version } = order;
  const result = await tx.order.updateMany({
    where: { id, version }, data: { status, version: { increment: 1 }, ...change.payment },
  });
  if (!result.count) throw invalid(id);
  await tx.statusChange.create({ data: { orderId: id, fromStatus: order.status, toStatus: status, reason: change.reason } });
  const updated = await tx.order.findUniqueOrThrow({ where: { id }, include: detail });
  const extra = eventData(updated, change);
  if (extra) {
    const eventId = uuidv7();
    const type = 'order.' + status.toLowerCase();
    const payload = {
      id: eventId, type, source: 'order-service', time: new Date().toISOString(), correlationId,
      data: {
        orderId: id, userId: order.userId, status,
        customer: { name: order.customerName, email: order.customerEmail, phone: order.customerPhone },
        items: order.items.map(line), total: money(order.totalMinor), ...extra,
      },
    };
    await tx.outboxEvent.create({ data: { id: eventId, aggregateId: id, type, payload } });
  }
  return updated;
}

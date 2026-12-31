import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuthUser } from '../common/auth/auth.decorators';
import { ProblemException, Problems } from '../common/problem/problem';
import { PaymentMethod, PaymentStatus } from '../generated/proto/payment/v1/payment';
import { Downstream, trailer } from '../grpc/downstream';
import { PrismaService, isUniqueViolation, Tx } from '../prisma/prisma.service';
import { AdminListQuery, CreateOrderRequest, UpdateStatusRequest } from './input';
import { guard, invalid, statuses } from './state';
import { transition } from './transition';
import { detail, money, summary, Tracked, view } from './view';

function unavailable(target: 'product' | 'payment' | 'refund', orderId?: string) {
  return new ProblemException(target + '-unavailable', target + ' unavailable', 503,
    'Try again later.', { orderId, retryAfterSeconds: 15 }, { 'Retry-After': '15' });
}

function verifyCard(card: string) {
  // Luhn doubles every second digit, counting from the right.
  const sum = [...card].reverse().reduce((total, digit, index) => {
    const n = Number(digit) * (index % 2 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  if (sum % 10) throw new ProblemException('invalid-card', 'Invalid card', 422);
}

function replay(order: Tracked, hash: string) {
  if (order.requestHash !== hash) throw new ProblemException('idempotency-key-reuse', 'Idempotency key reused', 422);
  if (['PENDING', 'STOCK_RESERVED'].includes(order.status)) {
    throw new ProblemException('request-in-progress', 'Request in progress', 409, undefined, { orderId: order.id });
  }
  return { replayed: true, order: view(order) };
}

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(private readonly db: PrismaService, private readonly rpc: Downstream) {}

  async list({ page, limit, status, q }: AdminListQuery, userId?: string) {
    // Prisma's UUID filter has no startsWith. Parameterized text search keeps UUID storage.
    const matches = q && await this.db.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders WHERE starts_with(id::text, lower(${q}))
        OR strpos(lower(customer_email), lower(${q})) > 0`;
    const where = { userId, status, ...(matches && { id: { in: matches.map((m) => m.id) } }) };
    const [orders, total] = await this.db.$transaction([
      this.db.order.findMany({ where, skip: (page - 1) * limit, take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { items: true } }),
      this.db.order.count({ where }),
    ]);
    return { items: orders.map(summary), page, limit, total };
  }

  /** Sales of the last `days` Tehran days (today included) and the status of every order. */
  async stats(days: number) {
    const [rows, counts] = await Promise.all([
      // One row per day, also for days without sales. A day starts at midnight in Tehran.
      this.db.$queryRaw<{ date: string; sales: bigint; orders: number }[]>`
        SELECT to_char(d.day, 'YYYY-MM-DD') AS date,
          COALESCE(SUM(o.total_minor), 0)::bigint AS sales,
          COUNT(o.id)::int AS orders
        FROM (SELECT (now() AT TIME ZONE 'Asia/Tehran')::date - n AS day
              FROM generate_series(0, ${days}::int - 1) AS n) AS d
        LEFT JOIN orders o ON o.status IN ('CONFIRMED', 'SHIPPED', 'DELIVERED')
          AND o.created_at >= d.day::timestamp AT TIME ZONE 'Asia/Tehran'
          AND o.created_at < (d.day + 1)::timestamp AT TIME ZONE 'Asia/Tehran'
        GROUP BY d.day
        ORDER BY d.day`,
      this.db.order.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      days,
      sales: money(rows.reduce((sum, row) => sum + row.sales, 0n)),
      orderCount: rows.reduce((sum, row) => sum + row.orders, 0),
      byStatus: statuses.map((status) => ({ status, count: counts.find((c) => c.status === status)?._count._all ?? 0 })),
      daily: rows.map((row) => ({ date: row.date, sales: money(row.sales), orderCount: row.orders })),
    };
  }

  async find(id: string, user: AuthUser, ownerOnly = false) {
    const order = await this.db.order.findUnique({ where: { id }, include: detail });
    if (!order || (order.userId !== user.id && (ownerOnly || user.role !== 'admin'))) throw Problems.notFound();
    return order;
  }

  async create(user: AuthUser, body: CreateOrderRequest, key: string, requestId: string) {
    if (!key || !/^[\w-]{8,64}$/.test(key)) throw Problems.malformed('A valid Idempotency-Key is required.');
    const { items, shippingAddress, payment } = body;
    verifyCard(payment.cardNumber);
    // Canonical key order makes JSON property order irrelevant. Only the digest is stored.
    const canonical = JSON.stringify(body, (_key, value) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
    });
    const hash = createHash('sha256').update(canonical).digest('hex');
    const where = { userId_idempotencyKey: { userId: user.id, idempotencyKey: key } };
    const existing = await this.db.order.findUnique({ where, include: detail });
    if (existing) return replay(existing, hash);

    const { books } = await this.rpc.books(items.map((i) => i.bookId.toLowerCase()), requestId)
      .catch(() => { throw unavailable('product'); });
    const lines = items.map(({ bookId, quantity }) => {
      const book = books.find((b) => b.bookId === bookId.toLowerCase());
      if (!book) throw new ProblemException('book-unavailable', 'Book unavailable', 409);
      if (book.price?.currency !== 'IRR' || !Number.isSafeInteger(book.price.amountMinor)) throw unavailable('product');
      return { bookId, quantity, unitPriceMinor: BigInt(book.price.amountMinor), titleSnapshot: book.title };
    });
    const totalMinor = lines.reduce((sum, i) => sum + i.unitPriceMinor * BigInt(i.quantity), 0n);
    if (!Number.isSafeInteger(Number(totalMinor))) throw unavailable('product');
    let order: Tracked;
    try {
      order = await this.db.order.create({
        data: {
          userId: user.id, customerEmail: user.email, customerName: user.name, customerPhone: shippingAddress.phone,
          shippingAddress: { ...shippingAddress }, totalMinor, idempotencyKey: key, requestHash: hash,
          items: { create: lines }, history: { create: { toStatus: 'PENDING' } },
        }, include: detail,
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
      return replay(await this.db.order.findUniqueOrThrow({ where, include: detail }), hash);
    }
    return { replayed: false, order: await this.checkout(order, payment.cardNumber, requestId) };
  }

  async retry(id: string, user: AuthUser, card: string, requestId: string) {
    const order = await this.find(id, user, true);
    if (order.status !== 'PAYMENT_FAILED') throw invalid(id);
    verifyCard(card);
    return this.checkout(order, card, requestId);
  }

  // Claim the version BEFORE any competing retry/cancel can touch the downstream services.
  private async claim(tx: Tx, order: Tracked) {
    const { id, version } = order;
    const result = await tx.order.updateMany({ where: { id, version }, data: { version: { increment: 1 } } });
    if (!result.count) throw invalid(id);
    return { ...order, version: version + 1 };
  }

  private async checkout(order: Tracked, cardNumber: string, requestId: string) {
    const { id, userId, items, totalMinor } = order;
    const reserved = await this.db.$transaction(async (tx) => {
      const locked = await this.claim(tx, order);
      try {
        await this.rpc.reserve(id, items.map(({ bookId, quantity }) => ({ bookId, quantity })), requestId);
      } catch (error) {
        const reason = trailer(error, 'error-reason');
        await transition(tx, locked, 'REJECTED', requestId, { reason: reason ?? 'product_unavailable' });
        if (reason === 'out_of_stock' || reason === 'book_unavailable') {
          return new ProblemException(reason.replaceAll('_', '-'), reason.replaceAll('_', ' '), 409, undefined, { orderId: id });
        }
        return unavailable('product', id);
      }
      return transition(tx, locked, 'STOCK_RESERVED', requestId, {
        payment: { paymentAttempts: order.paymentAttempts + 1, paymentStatus: null, paymentId: null, paymentFailureCode: null },
      });
    }, { timeout: 8000 });
    // Throw AFTER commit so returning an HTTP problem cannot undo the failure history.
    if (reserved instanceof ProblemException) throw reserved;

    let paymentId: string;
    try {
      const { payment } = await this.rpc.charge({
        orderId: id, userId, amount: money(totalMinor), method: PaymentMethod.PAYMENT_METHOD_CARD,
        cardNumber, idempotencyKey: id + ':' + reserved.paymentAttempts,
      }, requestId);
      if (!payment?.paymentId || payment.status !== PaymentStatus.PAYMENT_STATUS_SUCCEEDED) throw unavailable('payment', id);
      paymentId = payment.paymentId;
    } catch (error) {
      const code = trailer(error, 'error-reason');
      const declined = code === 'card_declined' || code === 'insufficient_funds';
      const reason = declined ? code : 'payment_unavailable';
      await this.release(id, requestId);
      await this.db.$transaction((tx) => transition(tx, reserved, 'PAYMENT_FAILED', requestId, {
        reason, payment: { paymentStatus: declined ? 'DECLINED' : 'FAILED', paymentFailureCode: reason,
          paymentId: trailer(error, 'payment-id') ?? null },
      }));
      if (declined) throw new ProblemException('payment-declined', 'Payment declined', 402, reason, { orderId: id });
      throw unavailable('payment', id);
    }
    try {
      await this.rpc.commit(id, requestId);
    } catch (error) {
      const reason = trailer(error, 'error-reason') === 'reservation_released' ? 'reservation_expired' : 'product_unavailable';
      // A paid reservation that could not commit needs both compensations, even after an outage.
      const pending = await this.db.order.update({ where: { id }, include: detail,
        data: { paymentId, paymentStatus: 'SUCCEEDED', paymentFailureCode: reason } });
      await this.compensate(pending, requestId);
      throw unavailable('product', id);
    }
    return view(await this.db.$transaction((tx) => transition(tx, reserved, 'CONFIRMED', requestId,
      { payment: { paymentId, paymentStatus: 'SUCCEEDED' } })));
  }

  private async compensate(order: Tracked, requestId: string) {
    const reason = order.paymentFailureCode ?? 'product_unavailable';
    await this.refund(order.id, order.paymentId!, reason, requestId);
    await this.rpc.release(order.id, requestId).catch(() => { throw unavailable('product', order.id); });
    await this.db.$transaction((tx) => transition(tx, order, 'CANCELLED', requestId, {
      reason, cancelledBy: 'admin', payment: { paymentStatus: 'REFUNDED', paymentFailureCode: null },
    }));
  }

  // Both gRPC calls are idempotent. Only one replica can commit the versioned transition.
  @Cron('*/30 * * * * *', { waitForCompletion: true })
  async retryCompensation() {
    const pending = await this.db.order.findMany({
      where: { status: 'STOCK_RESERVED', paymentStatus: 'SUCCEEDED', updatedAt: { lt: new Date(Date.now() - 30000) } },
      include: detail, take: 10, orderBy: { updatedAt: 'asc' },
    });
    for (const order of pending) {
      try {
        await this.compensate(order, order.id);
      } catch {
        this.logger.warn({ orderId: order.id }, 'stock compensation pending');
      }
    }
  }

  private async release(id: string, requestId: string) {
    try {
      await this.rpc.release(id, requestId);
    } catch {
      this.logger.warn({ orderId: id, requestId }, 'release failed, check stock after reservation expiry');
    }
  }

  private async refund(id: string, paymentId: string, reason: string, requestId: string) {
    try {
      const { payment } = await this.rpc.refund(paymentId, reason, requestId);
      if (payment?.status !== PaymentStatus.PAYMENT_STATUS_REFUNDED) throw unavailable('refund', id);
    } catch {
      throw unavailable('refund', id);
    }
  }

  async cancel(id: string, user: AuthUser, note: string | undefined, requestId: string) {
    const order = await this.find(id, user);
    if (!['CONFIRMED', 'PAYMENT_FAILED'].includes(order.status)) throw invalid(id);
    const reason = note || 'cancelled_by_' + user.role;
    const result = await this.db.$transaction(async (tx) => {
      const locked = await this.claim(tx, order);
      const paid = order.status === 'CONFIRMED';
      if (paid) {
        if (order.paymentStatus !== 'REFUNDED') await this.refund(id, order.paymentId!, reason, requestId);
        try {
          await this.rpc.release(id, requestId);
        } catch {
          // A refund cannot be rolled back. Block shipping until cancellation is retried.
          await tx.order.update({ where: { id }, data: { paymentStatus: 'REFUNDED' } });
          return unavailable('product', id);
        }
      }
      return view(await transition(tx, locked, 'CANCELLED', requestId, {
        reason, cancelledBy: user.role, payment: paid ? { paymentStatus: 'REFUNDED' } : {},
      }));
    }, { timeout: 16000 });
    if (result instanceof ProblemException) throw result;
    return result;
  }

  async update(id: string, user: AuthUser, body: UpdateStatusRequest, requestId: string) {
    const order = await this.find(id, user);
    if (order.paymentStatus === 'REFUNDED') throw invalid(id);
    guard(order, body.status);
    return view(await this.db.$transaction((tx) => transition(tx, order, body.status, requestId, { reason: body.reason })));
  }
}

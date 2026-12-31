import { Inject, Injectable, Logger } from '@nestjs/common';
import { Counter } from '@prometheus-io/client';
import { BooksService } from '../books/books.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { APP_CONFIG, AppConfig } from '../config/config';
import { MongoService } from '../mongo/mongo.service';
import { BookDoc, Money, ReservationDoc, ReservationItem, ReservationState } from '../mongo/schemas';

/** Why a stock call failed. The gRPC layer maps these to status codes + trailing metadata. */
export type StockErrorKind = 'invalid_argument' | 'failed_precondition' | 'not_found';

export class StockError extends Error {
  constructor(
    readonly kind: StockErrorKind,
    message: string,
    /** error-reason metadata: out_of_stock, book_unavailable, reservation_committed, reservation_released. */
    readonly reason?: string,
    readonly bookId?: string,
    readonly available?: number,
  ) {
    super(message);
  }
}

export interface BookInfo {
  bookId: string;
  title: string;
  price: Money;
  available: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ITEMS = 20;
const MAX_QUANTITY = 10;
const SWEEP_BATCH = 100;

/**
 * Stock reservations for the checkout saga (proto/product/v1/product.proto).
 *
 * MongoDB runs as a single node, so there are no multi-document transactions. Instead:
 * - every stock change is ONE atomic conditional update on one book (`$inc` guarded by a filter);
 * - the `reservations` document (one per order) makes every call idempotent by order ID;
 * - every status change of a reservation is a guarded update (`{ _id, status: <expected> }`),
 *   so two concurrent calls for the same order can never both apply their stock changes.
 */
@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name);
  private readonly operations: Counter<'operation' | 'result'>;

  constructor(
    private readonly mongo: MongoService,
    private readonly books: BooksService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    metrics: MetricsService,
  ) {
    this.operations = metrics.counter('stock_operations_total', 'Stock reservation calls by operation and result.', [
      'operation',
      'result',
    ]);
  }

  // ----------------------------------------------------------------------------- GetBooks

  async getBooks(bookIds: string[]): Promise<BookInfo[]> {
    const ids = normalizeIds(bookIds, 'book_ids');
    const docs = await this.mongo.books
      .find({ _id: { $in: ids }, deletedAt: null }, { title: 1, price: 1, stock: 1 })
      .lean<BookDoc[]>();
    return docs.map((b) => ({ bookId: b._id, title: b.title, price: b.price, available: b.stock.available }));
  }

  // ------------------------------------------------------------------------- ReserveStock

  async reserve(orderIdRaw: string, itemsRaw: ReservationItem[]): Promise<ReservationDoc> {
    const orderId = normalizeId(orderIdRaw, 'order_id');
    const items = normalizeItems(itemsRaw);

    const existing = await this.findReservation(orderId);
    if (existing?.status === 'RESERVED') return this.count('reserve', 'already_reserved', existing);
    if (existing?.status === 'COMMITTED') throw this.committed(orderId);

    // 1. Take the copies (all items or none).
    try {
      await this.takeAll(items);
    } catch (e) {
      // A duplicate call for this order (a retry while the first call was still running) may
      // have taken the copies first: then this call succeeds with that reservation.
      const winner = e instanceof StockError ? await this.findReservation(orderId) : null;
      if (winner?.status === 'RESERVED') return this.count('reserve', 'already_reserved', winner);
      throw e;
    }

    // 2. Record the reservation. If a concurrent call for the same order recorded one first,
    //    give our copies back and answer like that call did.
    const expiresAt = new Date(Date.now() + this.config.reservations.ttlSeconds * 1000);
    let recorded: ReservationDoc | null;
    if (!existing) {
      recorded = await this.mongo.reservations
        .create({ _id: orderId, items, status: 'RESERVED', expiresAt })
        .then((d) => d.toObject<ReservationDoc>())
        .catch((e: { code?: number }) => {
          if (e.code === 11000) return null;
          throw e;
        });
    } else {
      // RELEASED earlier (failed payment): reserve again for the payment retry.
      recorded = await this.mongo.reservations
        .findOneAndUpdate(
          { _id: orderId, status: 'RELEASED' },
          { $set: { status: 'RESERVED', items, expiresAt } },
          { returnDocument: 'after' },
        )
        .lean<ReservationDoc>();
    }
    if (!recorded) {
      await this.giveBack(items, 'RESERVED');
      const winner = await this.findReservation(orderId);
      if (winner?.status === 'RESERVED') return this.count('reserve', 'already_reserved', winner);
      if (winner?.status === 'COMMITTED') throw this.committed(orderId);
      // Released again in between: extremely unlikely; the caller may retry.
      throw new Error(`reservation ${orderId} changed concurrently`);
    }

    await this.books.invalidate(items.map((i) => i.bookId), false);
    this.logger.log({ orderId, items: items.length, expiresAt: expiresAt.toISOString() }, 'stock reserved');
    return this.count('reserve', 'reserved', recorded);
  }

  // -------------------------------------------------------------------------- CommitStock

  async commit(orderIdRaw: string): Promise<void> {
    const orderId = normalizeId(orderIdRaw, 'order_id');
    const before = await this.transition(orderId, ['RESERVED'], 'COMMITTED');
    if (before) {
      // Sold: the copies leave `reserved` for good and count as sold.
      await this.applyToBooks(before.items, (q) => ({ 'stock.reserved': -q, soldCount: q }));
      await this.books.invalidate(before.items.map((i) => i.bookId), false);
      this.logger.log({ orderId }, 'stock committed');
      this.count('commit', 'committed');
      return;
    }
    const current = await this.findReservation(orderId);
    if (!current) {
      this.count('commit', 'not_found');
      throw new StockError('not_found', `Order ${orderId} has no reservation.`);
    }
    if (current.status === 'COMMITTED') {
      this.count('commit', 'already_committed');
      return;
    }
    this.count('commit', 'released');
    throw new StockError(
      'failed_precondition',
      `The reservation of order ${orderId} was already released (it may have expired).`,
      'reservation_released',
    );
  }

  // ------------------------------------------------------------------------- ReleaseStock

  /** Returns the status after the call, or null if the order never had a reservation. */
  async release(orderIdRaw: string): Promise<ReservationState | null> {
    const orderId = normalizeId(orderIdRaw, 'order_id');
    const before = await this.transition(orderId, ['RESERVED', 'COMMITTED'], 'RELEASED');
    if (before) {
      await this.giveBack(before.items, before.status);
      await this.books.invalidate(before.items.map((i) => i.bookId), false);
      this.logger.log({ orderId, from: before.status }, 'stock released');
      this.count('release', `released_from_${before.status.toLowerCase()}`);
      return 'RELEASED';
    }
    const current = await this.findReservation(orderId);
    this.count('release', current ? 'already_released' : 'no_reservation');
    return current ? 'RELEASED' : null;
  }

  // ------------------------------------------------------------------------------ sweeper

  /**
   * Releases RESERVED reservations past `expiresAt` (Order never committed or released them).
   * Safe with several replicas: each release is a guarded transition, so only one replica
   * gives a reservation's copies back.
   */
  async releaseExpired(now = new Date()): Promise<number> {
    const expired = await this.mongo.reservations
      .find({ status: 'RESERVED', expiresAt: { $lt: now } }, { _id: 1 })
      .limit(SWEEP_BATCH)
      .lean<Pick<ReservationDoc, '_id'>[]>();
    let released = 0;
    for (const { _id } of expired) {
      const before = await this.mongo.reservations
        .findOneAndUpdate(
          { _id, status: 'RESERVED', expiresAt: { $lt: now } },
          { $set: { status: 'RELEASED' } },
          { returnDocument: 'before' },
        )
        .lean<ReservationDoc>();
      if (!before) continue;
      await this.giveBack(before.items, 'RESERVED');
      await this.books.invalidate(before.items.map((i) => i.bookId), false);
      this.logger.warn({ orderId: _id }, 'expired reservation released');
      this.count('expire', 'released');
      released++;
    }
    return released;
  }

  // ------------------------------------------------------------------------------ helpers

  private findReservation(orderId: string): Promise<ReservationDoc | null> {
    return this.mongo.reservations.findById(orderId).lean<ReservationDoc>();
  }

  /** Moves the reservation from one of `from` to `to`; returns it as it was before, or null. */
  private transition(orderId: string, from: ReservationState[], to: ReservationState): Promise<ReservationDoc | null> {
    return this.mongo.reservations
      .findOneAndUpdate({ _id: orderId, status: { $in: from } }, { $set: { status: to } }, { returnDocument: 'before' })
      .lean<ReservationDoc>();
  }

  /**
   * available -= qty, reserved += qty for every item, each only if enough copies are available.
   * If one item fails, the items already taken in this call are given back (local compensation).
   */
  private async takeAll(items: ReservationItem[]): Promise<void> {
    const taken: ReservationItem[] = [];
    for (const item of items) {
      const res = await this.mongo.books.updateOne(
        { _id: item.bookId, deletedAt: null, 'stock.available': { $gte: item.quantity } },
        { $inc: { 'stock.available': -item.quantity, 'stock.reserved': item.quantity } },
      );
      if (res.modifiedCount === 1) {
        taken.push(item);
        continue;
      }
      await this.giveBack(taken, 'RESERVED');
      throw await this.whyNotAvailable(item);
    }
  }

  private async whyNotAvailable(item: ReservationItem): Promise<StockError> {
    const book = await this.mongo.books.findOne({ _id: item.bookId }, { stock: 1, deletedAt: 1 }).lean<BookDoc>();
    if (!book || book.deletedAt) {
      this.count('reserve', 'book_unavailable');
      return new StockError('failed_precondition', `Book ${item.bookId} does not exist.`, 'book_unavailable', item.bookId);
    }
    this.count('reserve', 'out_of_stock');
    return new StockError(
      'failed_precondition',
      `Only ${book.stock.available} copies of book ${item.bookId} are available.`,
      'out_of_stock',
      item.bookId,
      book.stock.available,
    );
  }

  /** Copies go back to `available`: from `reserved` (RESERVED) or from sold (COMMITTED). */
  private async giveBack(items: ReservationItem[], from: ReservationState): Promise<void> {
    if (from !== 'COMMITTED') {
      return this.applyToBooks(items, (q) => ({ 'stock.reserved': -q, 'stock.available': q }));
    }
    await Promise.all(items.map((i) => this.returnSold(i)));
  }

  /**
   * One `$inc` returns the copies and takes them off `soldCount`. A sale from before `soldCount`
   * existed was never counted: then only the stock changes, so the count never goes below zero.
   */
  private async returnSold({ bookId, quantity }: ReservationItem): Promise<void> {
    const res = await this.mongo.books.updateOne(
      { _id: bookId, soldCount: { $gte: quantity } },
      { $inc: { 'stock.available': quantity, soldCount: -quantity } },
    );
    if (res.matchedCount === 0) {
      await this.mongo.books.updateOne({ _id: bookId }, { $inc: { 'stock.available': quantity } });
    }
  }

  private async applyToBooks(items: ReservationItem[], inc: (qty: number) => Record<string, number>): Promise<void> {
    // By _id only (not deletedAt): a book deleted meanwhile still gets its copies back.
    await Promise.all(items.map((i) => this.mongo.books.updateOne({ _id: i.bookId }, { $inc: inc(i.quantity) })));
  }

  private committed(orderId: string): StockError {
    this.count('reserve', 'committed');
    return new StockError('failed_precondition', `Order ${orderId} is already committed.`, 'reservation_committed');
  }

  private count<T>(operation: string, result: string, value?: T): T {
    this.operations.inc({ operation, result });
    return value as T;
  }
}

// ----------------------------------------------------------------------- request checks

function normalizeId(id: string, field: string): string {
  if (typeof id !== 'string' || !UUID.test(id)) throw new StockError('invalid_argument', `${field} must be a UUID.`);
  return id.toLowerCase();
}

function normalizeIds(ids: string[], field: string): string[] {
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_ITEMS) {
    throw new StockError('invalid_argument', `${field} must hold 1-${MAX_ITEMS} IDs.`);
  }
  const out = ids.map((id) => normalizeId(id, field));
  if (new Set(out).size !== out.length) throw new StockError('invalid_argument', `${field} must not repeat a book.`);
  return out;
}

export function normalizeItems(items: ReservationItem[]): ReservationItem[] {
  if (!Array.isArray(items) || items.length < 1 || items.length > MAX_ITEMS) {
    throw new StockError('invalid_argument', `items must hold 1-${MAX_ITEMS} entries.`);
  }
  const out = items.map((i, n) => {
    const quantity = Number(i?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new StockError('invalid_argument', `items[${n}].quantity must be 1-${MAX_QUANTITY}.`);
    }
    return { bookId: normalizeId(i?.bookId, `items[${n}].book_id`), quantity };
  });
  if (new Set(out.map((i) => i.bookId)).size !== out.length) {
    throw new StockError('invalid_argument', 'items must not repeat a book.');
  }
  return out;
}

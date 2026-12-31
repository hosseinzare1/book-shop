/**
 * Integration test of the gRPC API (product.v1.ProductService) with a real gRPC client against
 * the real app, MongoDB and Redis (Testcontainers). Proves the stock rules of the checkout saga:
 * idempotency by order ID, all-or-nothing reservations, the sweeper, and above all that
 * concurrent orders can NEVER oversell a book.
 */
import { status } from '@grpc/grpc-js';
import { randomUUID } from 'node:crypto';
import { CacheService } from '../src/cache/cache.service';
import { uuidv7 } from '../src/ids/uuidv7';
import { SeedService } from '../src/seed/seed.service';
import { ReservationSweeper } from '../src/stock/reservation-sweeper';
import { StockService } from '../src/stock/stock.service';
import { CATEGORIES, TestEnv, grpcClient, grpcFailure, startTestApp } from './helpers/app';

jest.setTimeout(180_000);

describe('product-service gRPC (integration)', () => {
  let env: TestEnv;
  let client: ReturnType<typeof grpcClient>;

  beforeAll(async () => {
    env = await startTestApp();
    client = grpcClient(env.grpcPort);
  });

  afterAll(async () => {
    client?.close();
    await env?.close();
  });

  let isbnSeq = 200000000;
  async function book(available: number, extra: Record<string, unknown> = {}): Promise<string> {
    const id = uuidv7();
    await env.mongo.books.create({
      _id: id,
      isbn: `979${isbnSeq++}0`,
      title: `Book ${id.slice(-6)}`,
      slug: `book-${id}`,
      authors: ['Test Author'],
      categories: ['fantasy'],
      language: 'en',
      price: { amountMinor: 2500000, currency: 'IRR' },
      stock: { available, reserved: 0 },
      ...extra,
    });
    return id;
  }
  const stockOf = async (id: string) => (await env.mongo.books.findById(id).lean())!.stock;
  const soldOf = async (id: string) => (await env.mongo.books.findById(id).lean())!.soldCount;
  const reserve = (orderId: string, items: [string, number][]) =>
    client.reserveStock({ orderId, items: items.map(([bookId, quantity]) => ({ bookId, quantity })) });

  describe('GetBooks', () => {
    it('returns title, price and availability; leaves out unknown and deleted books', async () => {
      const a = await book(3);
      const deleted = await book(1, { deletedAt: new Date() });
      const res = await client.getBooks({ bookIds: [a, deleted, randomUUID()] });
      expect(res.books).toEqual([{ bookId: a, title: expect.any(String), price: { amountMinor: 2500000, currency: 'IRR' }, available: 3 }]);
    });

    it('rejects empty, oversized or malformed requests with INVALID_ARGUMENT', async () => {
      for (const bookIds of [[], ['nope'], Array.from({ length: 21 }, () => randomUUID())]) {
        await expect(client.getBooks({ bookIds })).rejects.toMatchObject({ code: status.INVALID_ARGUMENT });
      }
    });
  });

  describe('ReserveStock / CommitStock / ReleaseStock', () => {
    it('runs the happy path: reserve -> commit, each call idempotent', async () => {
      const id = await book(5);
      const order = randomUUID();

      const r1 = await reserve(order, [[id, 2]]);
      expect(r1.status).toBe('RESERVATION_STATUS_RESERVED');
      expect(r1.expiresAt.seconds * 1000).toBeGreaterThan(Date.now() + 4 * 60_000);
      expect(await stockOf(id)).toEqual({ available: 3, reserved: 2 });

      // Order retries after a lost response: nothing changes.
      expect((await reserve(order, [[id, 2]])).status).toBe('RESERVATION_STATUS_RESERVED');
      expect(await stockOf(id)).toEqual({ available: 3, reserved: 2 });

      expect((await client.commitStock({ orderId: order })).status).toBe('RESERVATION_STATUS_COMMITTED');
      expect((await client.commitStock({ orderId: order })).status).toBe('RESERVATION_STATUS_COMMITTED');
      expect(await stockOf(id)).toEqual({ available: 3, reserved: 0 });

      // Reserving a committed order is a business error.
      expect(grpcFailure(await reserve(order, [[id, 1]]).catch((e) => e))).toMatchObject({
        code: status.FAILED_PRECONDITION,
        reason: 'reservation_committed',
      });
    });

    it('compensation: release after a failed payment, then reserve again for the retry', async () => {
      const id = await book(4);
      const order = randomUUID();
      await reserve(order, [[id, 3]]);
      expect((await client.releaseStock({ orderId: order })).status).toBe('RESERVATION_STATUS_RELEASED');
      expect((await client.releaseStock({ orderId: order })).status).toBe('RESERVATION_STATUS_RELEASED');
      expect(await stockOf(id)).toEqual({ available: 4, reserved: 0 });

      expect((await reserve(order, [[id, 3]])).status).toBe('RESERVATION_STATUS_RESERVED');
      expect(await stockOf(id)).toEqual({ available: 1, reserved: 3 });
    });

    it('cancel after payment: releasing a committed order returns the sold copies', async () => {
      const id = await book(2);
      const order = randomUUID();
      await reserve(order, [[id, 2]]);
      await client.commitStock({ orderId: order });
      expect(await stockOf(id)).toEqual({ available: 0, reserved: 0 });
      await client.releaseStock({ orderId: order });
      expect(await stockOf(id)).toEqual({ available: 2, reserved: 0 });
    });

    it('is all-or-nothing: one missing item gives back the items already reserved', async () => {
      const plenty = await book(10);
      const scarce = await book(1);
      const failure = grpcFailure(await reserve(randomUUID(), [[plenty, 3], [scarce, 2]]).catch((e) => e));
      expect(failure).toEqual({ code: status.FAILED_PRECONDITION, reason: 'out_of_stock', bookId: scarce, available: '1' });
      expect(await stockOf(plenty)).toEqual({ available: 10, reserved: 0 });
      expect(await stockOf(scarce)).toEqual({ available: 1, reserved: 0 });

      const unknown = randomUUID();
      expect(grpcFailure(await reserve(randomUUID(), [[plenty, 1], [unknown, 1]]).catch((e) => e))).toMatchObject({
        code: status.FAILED_PRECONDITION,
        reason: 'book_unavailable',
        bookId: unknown,
      });
      expect(await stockOf(plenty)).toEqual({ available: 10, reserved: 0 });
    });

    it('answers unknown orders: Commit -> NOT_FOUND, Release -> OK (UNSPECIFIED)', async () => {
      await expect(client.commitStock({ orderId: randomUUID() })).rejects.toMatchObject({ code: status.NOT_FOUND });
      expect((await client.releaseStock({ orderId: randomUUID() })).status).toBe('RESERVATION_STATUS_UNSPECIFIED');
      await expect(client.commitStock({ orderId: 'x' })).rejects.toMatchObject({ code: status.INVALID_ARGUMENT });
      await expect(reserve(randomUUID(), [])).rejects.toMatchObject({ code: status.INVALID_ARGUMENT });
    });
  });

  describe('soldCount', () => {
    it('counts a sale once on commit and takes it off once on release', async () => {
      const id = await book(10);
      const order = randomUUID();
      await reserve(order, [[id, 3]]);
      expect(await soldOf(id)).toBe(0);
      await Promise.all([client.commitStock({ orderId: order }), client.commitStock({ orderId: order })]);
      await client.commitStock({ orderId: order });
      expect(await soldOf(id)).toBe(3);

      await Promise.all([client.releaseStock({ orderId: order }), client.releaseStock({ orderId: order })]);
      await client.releaseStock({ orderId: order });
      expect(await soldOf(id)).toBe(0);
      expect(await stockOf(id)).toEqual({ available: 10, reserved: 0 });
    });

    it('does not change when a reservation is released or expires', async () => {
      const id = await book(10, { soldCount: 4 });
      const released = randomUUID();
      await reserve(released, [[id, 2]]);
      await client.releaseStock({ orderId: released });
      await reserve(randomUUID(), [[id, 2]]);
      await env.app.get(StockService).releaseExpired(new Date(Date.now() + 6 * 60_000));
      expect(await stockOf(id)).toEqual({ available: 10, reserved: 0 });
      expect(await soldOf(id)).toBe(4);
    });

    it('returns the copies of a sale that was never counted without going below zero', async () => {
      const id = await book(2);
      const order = randomUUID();
      await reserve(order, [[id, 2]]);
      await client.commitStock({ orderId: order });
      await env.mongo.books.updateOne({ _id: id }, { $unset: { soldCount: 1 } }); // sold before the field existed

      await client.releaseStock({ orderId: order });
      expect(await stockOf(id)).toEqual({ available: 2, reserved: 0 });
      expect(await soldOf(id)).toBeUndefined();
    });

    it('seed backfills missing counts from committed reservations and never overwrites one', async () => {
      const old = await book(20);
      const unsold = await book(5);
      const counted = await book(5, { soldCount: 9 });
      for (const quantity of [2, 3]) {
        const order = randomUUID();
        await reserve(order, [[old, quantity], [counted, 1]]);
        await client.commitStock({ orderId: order });
      }
      await reserve(randomUUID(), [[old, 4]]); // only reserved: not a sale
      await env.mongo.books.updateMany({ _id: { $in: [old, unsold] } }, { $unset: { soldCount: 1 } });

      const seed = new SeedService(env.mongo, env.app.get(CacheService));
      await seed.seed(CATEGORIES, []);
      expect([await soldOf(old), await soldOf(unsold), await soldOf(counted)]).toEqual([5, 0, 11]);
      await seed.seed(CATEGORIES, []);
      expect([await soldOf(old), await soldOf(unsold), await soldOf(counted)]).toEqual([5, 0, 11]);
    });
  });

  describe('sweeper', () => {
    it('releases expired reservations once; a late commit then fails with reservation_released', async () => {
      const id = await book(3);
      const order = randomUUID();
      await reserve(order, [[id, 3]]);
      const stock = env.app.get(StockService);

      expect(await stock.releaseExpired(new Date())).toBe(0); // not expired yet
      const later = new Date(Date.now() + 6 * 60_000);
      const [a, b] = await Promise.all([stock.releaseExpired(later), stock.releaseExpired(later)]); // two "replicas"
      expect(a + b).toBeGreaterThanOrEqual(1);
      expect(await stockOf(id)).toEqual({ available: 3, reserved: 0 });

      expect(grpcFailure(await client.commitStock({ orderId: order }).catch((e) => e))).toMatchObject({
        code: status.FAILED_PRECONDITION,
        reason: 'reservation_released',
      });
      expect(await env.app.get(ReservationSweeper).sweep()).toBe(0);
    });
  });

  describe('concurrency: no overselling', () => {
    it('50 orders race for 10 copies: exactly 10 win, stock never negative', async () => {
      const id = await book(10);
      const results = await Promise.allSettled(Array.from({ length: 50 }, () => reserve(randomUUID(), [[id, 1]])));

      const won = results.filter((r) => r.status === 'fulfilled');
      const lost = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(won).toHaveLength(10);
      expect(lost).toHaveLength(40);
      for (const r of lost) expect(grpcFailure(r.reason)).toMatchObject({ code: status.FAILED_PRECONDITION, reason: 'out_of_stock' });
      expect(await stockOf(id)).toEqual({ available: 0, reserved: 10 });
      expect(await env.mongo.reservations.countDocuments({ 'items.bookId': id, status: 'RESERVED' })).toBe(10);
    });

    it('multi-book orders racing for the same books never leave half-reserved stock', async () => {
      const a = await book(6);
      const b = await book(6);
      // Each order wants 2 of A and 2 of B (in different orders, to mix the update order): at most 3 can win.
      const results = await Promise.allSettled(
        Array.from({ length: 20 }, (_, i) => reserve(randomUUID(), i % 2 ? [[a, 2], [b, 2]] : [[b, 2], [a, 2]])),
      );
      const won = results.filter((r) => r.status === 'fulfilled').length;
      expect(won).toBeLessThanOrEqual(3);
      expect(await stockOf(a)).toEqual({ available: 6 - 2 * won, reserved: 2 * won });
      expect(await stockOf(b)).toEqual({ available: 6 - 2 * won, reserved: 2 * won });
    });

    it('the same order retried 20 times in parallel reserves only once', async () => {
      const id = await book(100);
      const order = randomUUID();
      const results = await Promise.allSettled(Array.from({ length: 20 }, () => reserve(order, [[id, 3]])));
      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
      expect(await stockOf(id)).toEqual({ available: 97, reserved: 3 });
      expect(await env.mongo.reservations.countDocuments({ _id: order })).toBe(1);
    });

    it('commit and release racing for one order apply exactly one of them', async () => {
      const id = await book(5);
      const order = randomUUID();
      await reserve(order, [[id, 2]]);
      await Promise.allSettled([client.commitStock({ orderId: order }), client.releaseStock({ orderId: order })]);
      const s = await stockOf(id);
      // Either committed then released (5/0), released first (5/0), or committed only (3/0): never reserved left over.
      expect(s.reserved).toBe(0);
      expect([3, 5]).toContain(s.available);
    });
  });
});

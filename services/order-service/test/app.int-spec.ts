import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { Metadata } from '@grpc/grpc-js';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { connect } from 'amqplib';
import { SignJWT, importPKCS8 } from 'jose';
import request from 'supertest';
import { App } from 'supertest/types';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { EventPublisher } from '../src/events/event-publisher.service';
import { Outbox } from '../src/events/outbox.service';
import { Downstream } from '../src/grpc/downstream';
import { OrdersService } from '../src/orders/orders.service';
import { statuses } from '../src/orders/state';
import { PrismaService } from '../src/prisma/prisma.service';
import { writeTestKeys } from './helpers/keys';

jest.setTimeout(180000);

const rpc = {
  books: jest.fn(), reserve: jest.fn(), commit: jest.fn(), release: jest.fn(), charge: jest.fn(), refund: jest.fn(),
};
const payment = { method: 'card', cardNumber: '4242424242424242' };
const bookId = randomUUID();
const body = {
  payment, items: [{ bookId, quantity: 2 }],
  shippingAddress: { recipientName: 'Sara', phone: '+989121234567', province: 'Tehran', city: 'Tehran', line1: 'Azadi', postalCode: '1458889694' },
};
const paymentId = randomUUID();
const tehranDate = (at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(at);
function failure(reason: string) {
  const metadata = new Metadata();
  metadata.set('error-reason', reason);
  metadata.set('payment-id', paymentId);
  return { metadata };
}

describe('checkout, PostgreSQL and RabbitMQ', () => {
  let pg: StartedPostgreSqlContainer;
  let rabbit: StartedTestContainer;
  let app: NestExpressApplication;
  let http: App;
  let db: PrismaService;
  let owner: string, other: string, admin: string;
  let broker: EventPublisher;
  let url: string;
  const create = (key = randomUUID(), data = body) => request(http).post('/orders')
    .set('Authorization', owner).set('Idempotency-Key', key).set('X-Request-ID', 'checkout').send(data);
  const get = (path: string, token = owner) => request(http).get(path).set('Authorization', token);
  const action = (id: string, path: string, token = owner) => request(http).post('/orders/' + id + '/' + path).set('Authorization', token);
  const update = (id: string, status: string) => request(http).patch('/admin/orders/' + id + '/status')
    .set('Authorization', admin).send({ status, reason: 'Tracking' });

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgres:18.7-alpine').withDatabase('order_db').start();
    rabbit = await new GenericContainer('rabbitmq:4.4.1-management-alpine').withExposedPorts(5672)
      .withWaitStrategy(Wait.forLogMessage(/Server startup complete/)).start();
    url = 'amqp://' + rabbit.getHost() + ':' + rabbit.getMappedPort(5672);
    const keys = await writeTestKeys();
    const key = await importPKCS8(keys.privatePem, 'RS256');
    const sign = async (role: string) => 'Bearer ' + await new SignJWT({ role, email: 'sara@example.com', name: 'Sara' })
      .setProtectedHeader({ alg: 'RS256' }).setSubject(randomUUID()).setIssuer('bookshop-user-service')
      .setAudience('bookshop').setExpirationTime('1h').sign(key);
    [owner, other, admin] = await Promise.all([sign('customer'), sign('customer'), sign('admin')]);
    Object.assign(process.env, { LOG_LEVEL: 'silent', JWT_PUBLIC_KEY_FILE: keys.publicFile,
      ORDER_DB_URL: pg.getConnectionUri(), RABBITMQ_URL: url });
    execFileSync('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], { env: { ...process.env } });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(Downstream).useValue(rpc).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
    db = app.get(PrismaService);
    broker = app.get(EventPublisher);
    http = app.getHttpServer();
    for (let i = 0; i < 100 && !broker.isConnected(); i++) await sleep(100);
    expect(broker.isConnected()).toBe(true);
  });

  afterAll(async () => {
    await app?.close();
    await rabbit?.stop();
    await pg?.stop();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    rpc.books.mockResolvedValue({ books: [{ bookId, title: 'Dune', price: { currency: 'IRR', amountMinor: 4500000 } }] });
    rpc.charge.mockResolvedValue({ payment: { paymentId, status: 2 } });
    rpc.release.mockResolvedValue({});
    rpc.refund.mockResolvedValue({ payment: { paymentId, status: 5 } });
  });

  // Runs first, while the database is empty.
  it('answers statistics of an empty shop to admins only and validates days', async () => {
    await request(http).get('/admin/orders/stats').expect(401);
    await get('/admin/orders/stats').expect(403);
    for (const days of ['0', '91', '1.5', 'x', '']) {
      const res = await get('/admin/orders/stats?days=' + days, admin).expect(422);
      expect(res.body.errors).toEqual([expect.objectContaining({ field: 'days' })]);
    }
    const { body } = await get('/admin/orders/stats', admin).expect(200);
    const zero = { amountMinor: 0, currency: 'IRR' };
    expect(body).toMatchObject({ days: 14, sales: zero, orderCount: 0 });
    expect(body.byStatus).toEqual(statuses.map((status) => ({ status, count: 0 })));
    expect(body.daily).toHaveLength(14);
    expect(body.daily.at(-1)).toEqual({ date: tehranDate(new Date()), sales: zero, orderCount: 0 });
    expect((await get('/admin/orders/stats?days=90', admin).expect(200)).body.daily).toHaveLength(90);
  });

  it('counts paid orders per Tehran day and all orders per status', async () => {
    const today = tehranDate(new Date());
    const midnight = new Date(today + 'T00:00:00+03:30').getTime();
    const day = 86_400_000;
    const add = (status: string, totalMinor: number, at: number) => db.order.create({ data: {
      userId: randomUUID(), customerEmail: 'stats@example.com', customerName: 'Stats', shippingAddress: {},
      idempotencyKey: randomUUID(), requestHash: '0'.repeat(64), status, totalMinor, createdAt: new Date(at),
    } });
    await add('CONFIRMED', 100, midnight); // first moment of today
    await add('SHIPPED', 20, midnight - 1); // last moment of yesterday
    await add('DELIVERED', 3, midnight - day); // first moment of yesterday
    await add('CONFIRMED', 7000, midnight - 2 * day - 1); // before a 3-day period
    await add('CANCELLED', 500, midnight);
    await add('PAYMENT_FAILED', 600, midnight);

    const { body } = await get('/admin/orders/stats?days=3', admin).expect(200);
    const irr = (amountMinor: number) => ({ amountMinor, currency: 'IRR' });
    expect(body).toMatchObject({ days: 3, sales: irr(123), orderCount: 3 });
    expect(body.daily).toEqual([
      { date: tehranDate(new Date(midnight - 2 * day)), sales: irr(0), orderCount: 0 },
      { date: tehranDate(new Date(midnight - day)), sales: irr(23), orderCount: 2 },
      { date: today, sales: irr(100), orderCount: 1 },
    ]);
    expect(Object.fromEntries(body.byStatus.map((s: { status: string; count: number }) => [s.status, s.count]))).toEqual({
      PENDING: 0, STOCK_RESERVED: 0, PAYMENT_FAILED: 1, CONFIRMED: 2, SHIPPED: 1, DELIVERED: 1, REJECTED: 0, CANCELLED: 1,
    });
    await db.order.deleteMany({ where: { customerEmail: 'stats@example.com' } });
  });

  it('keeps unconfirmed events, then delivers the original ID and price snapshot', async () => {
    const blocked = jest.spyOn(broker, 'isConnected').mockReturnValue(false);
    const key = randomUUID();
    const { body: order, headers } = await create(key).expect(201);
    expect(headers.location).toBe('/orders/' + order.id);
    expect(order.total).toEqual({ currency: 'IRR', amountMinor: 9000000 });
    expect(order.statusHistory.map((h: { toStatus: string }) => h.toStatus)).toEqual(['PENDING', 'STOCK_RESERVED', 'CONFIRMED']);
    await create(key).expect(200).expect('Idempotent-Replayed', 'true');
    await create(key, { ...body, items: [{ bookId, quantity: 1 }] }).expect(422);
    expect(rpc.charge).toHaveBeenCalledTimes(1);
    const row = await db.outboxEvent.findFirstOrThrow({ where: { aggregateId: order.id } });
    expect(row.publishedAt).toBeNull();
    expect(JSON.stringify([row, order])).not.toContain(payment.cardNumber);
    const relay = app.get(Outbox);
    const nack = jest.spyOn(broker, 'publish').mockResolvedValue(false);
    blocked.mockRestore();
    await relay.tick();
    nack.mockRestore();
    expect(await db.outboxEvent.findUnique({ where: { id: row.id } })).toMatchObject({ publishedAt: null, attempts: 1 });
    await sleep(1150);
    await relay.tick();
    const conn = await connect(url);
    try {
      const channel = await conn.createChannel();
      const message = await channel.get('notification.q', { noAck: true });
      expect(message && JSON.parse(message.content.toString())).toMatchObject({
        id: row.id, type: 'order.confirmed', correlationId: 'checkout', data: { orderId: order.id, paymentId, total: order.total },
      });
      expect(await db.outboxEvent.findUnique({ where: { id: row.id } })).toMatchObject({ attempts: 2, publishedAt: expect.any(Date) });
    } finally { await conn.close(); }
  });

  it('validates input and protects owner and admin routes', async () => {
    await request(http).get('/orders').expect(401);
    await request(http).post('/orders').set('Authorization', owner).send(body).expect(400);
    await create(randomUUID(), { ...body, payment: { ...payment, cardNumber: '4242424242424241' } }).expect(422);
    await get('/admin/orders').expect(403);
    const { body: order } = await create().expect(201);
    const path = '/orders/' + order.id;
    await get(path, other).expect(404);
    await get(path, admin).expect(200);
    await get('/orders', other).expect(200).expect(({ body }) => expect(body.total).toBe(0));
    await get('/admin/orders?q=' + order.id.slice(0, 20), admin).expect(200).expect(({ body }) => expect(body.total).toBe(1));
    await get('/admin/orders?q=SARA&status=CONFIRMED', admin).expect(200).expect(({ body }) => expect(body.total).toBeGreaterThan(0));
    await update(order.id, 'DELIVERED').expect(409);
    await update(order.id, 'SHIPPED').expect(200);
    await action(order.id, 'cancel').expect(409);
    await update(order.id, 'DELIVERED').expect(200);
    expect(await db.outboxEvent.count({ where: { aggregateId: order.id } })).toBe(3);
  });

  it('rejects missing and sold-out books without charging', async () => {
    rpc.books.mockResolvedValueOnce({ books: [] });
    await create().expect(409);
    rpc.reserve.mockRejectedValueOnce(failure('out_of_stock'));
    const res = await create().expect(409);
    expect((await get('/orders/' + res.body.orderId)).body.status).toBe('REJECTED');
    expect(rpc.charge).not.toHaveBeenCalled();
  });

  it('answers 503 without charging while Product Service is unreachable', async () => {
    rpc.books.mockRejectedValueOnce(new Error('down'));
    const lookup = await create().expect(503).expect('Retry-After', '15');
    expect(lookup.body).toMatchObject({ type: 'https://bookshop.example/problems/product-unavailable' });
    expect(lookup.body).not.toHaveProperty('orderId'); // no prices, so no order was stored

    rpc.reserve.mockRejectedValueOnce(new Error('down'));
    const { body: { orderId } } = await create().expect(503);
    const { body: order } = await get('/orders/' + orderId).expect(200);
    expect(order.status).toBe('REJECTED');
    expect(order.statusHistory.at(-1)).toMatchObject({ toStatus: 'REJECTED', reason: 'product_unavailable' });
    expect(rpc.charge).not.toHaveBeenCalled();
  });

  it('releases on decline, retries once under contention and refunds once', async () => {
    rpc.charge.mockRejectedValueOnce(failure('card_declined'));
    const { body: { orderId } } = await create().expect(402);
    expect(rpc.release).toHaveBeenCalledTimes(1);
    await action(orderId, 'pay', admin).send({ payment }).expect(404);
    const retries = await Promise.all([1, 2].map(() => action(orderId, 'pay').send({ payment })));
    expect(retries.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(rpc.charge.mock.calls.map(([r]) => r.idempotencyKey)).toEqual([orderId + ':1', orderId + ':2']);
    rpc.refund.mockRejectedValueOnce(new Error('down'));
    await action(orderId, 'cancel').expect(503);
    expect((await get('/orders/' + orderId)).body.status).toBe('CONFIRMED');
    expect(rpc.release).toHaveBeenCalledTimes(1);
    const res = await action(orderId, 'cancel').expect(200);
    expect(res.body.payment.status).toBe('REFUNDED');
    await action(orderId, 'cancel').expect(409);
    expect(rpc.refund).toHaveBeenCalledTimes(2);
  });

  it('persists technical failure, supports unpaid cancellation and never refunds a decline', async () => {
    rpc.charge.mockRejectedValueOnce(new Error('open'));
    const res = await create().expect(503).expect('Retry-After', '15');
    const id = res.body.orderId;
    expect((await get('/orders/' + id)).body.payment.failureCode).toBe('payment_unavailable');
    await action(id, 'cancel').expect(200);
    expect(rpc.refund).not.toHaveBeenCalled();
  });

  it('refunds an expired reservation instead of confirming', async () => {
    rpc.commit.mockRejectedValueOnce(failure('reservation_released'));
    const res = await create().expect(503);
    expect((await get('/orders/' + res.body.orderId)).body.status).toBe('CANCELLED');
    expect(rpc.refund).toHaveBeenCalledTimes(1);
  });

  it('blocks shipment after refund if stock return fails and lets cancel finish', async () => {
    const { body: order } = await create().expect(201);
    rpc.release.mockRejectedValueOnce(new Error('down'));
    await action(order.id, 'cancel').expect(503);
    await update(order.id, 'SHIPPED').expect(409);
    await action(order.id, 'cancel').expect(200);
    expect(rpc.refund).toHaveBeenCalledTimes(1);
  });

  it('resumes interrupted compensation without a second charge', async () => {
    rpc.commit.mockRejectedValueOnce(new Error('down'));
    rpc.refund.mockRejectedValueOnce(new Error('down'));
    const res = await create().expect(503);
    const id = res.body.orderId;
    await db.order.update({ where: { id }, data: { updatedAt: new Date(0) } });
    await app.get(OrdersService).retryCompensation();
    expect((await get('/orders/' + id)).body.status).toBe('CANCELLED');
    expect(rpc.charge).toHaveBeenCalledTimes(1);
  });

  it('replays a concurrent key without a second charge', async () => {
    const key = randomUUID();
    const results = await Promise.all([create(key), create(key)]);
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect([200, 409]).toContain(results.find((r) => r.status !== 201)?.status);
    expect(rpc.charge).toHaveBeenCalledTimes(1);
  });

  it('serves probes and metrics', async () => {
    await get('/health/live').expect(200);
    await get('/health/ready').expect(200);
    await get('/metrics').expect(200).expect(/outbox_backlog/);
  });
});

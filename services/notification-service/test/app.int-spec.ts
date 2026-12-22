import request from 'supertest';
import { BrokerService, DEAD_LETTER_QUEUE, EXCHANGE, QUEUE, RETRY_QUEUE } from '../src/broker/broker.service';
import { EVENT_TYPES, ShopEvent } from '../src/events/event';
import { uuidv7 } from '../src/ids/uuidv7';
import { NotificationStore } from '../src/notifications/notification.store';
import { SUBJECTS, TEMPLATE_BY_EVENT } from '../src/templates/templates.service';
import { TestEnv, startTestApp, until } from './helpers/app';
import { USER_ID, makeEvent, toBuffer } from './helpers/events';

jest.setTimeout(60_000);

let env: TestEnv;
beforeAll(async () => {
  env = await startTestApp();
}, 180_000);
afterAll(() => env?.close());
afterEach(async () => {
  env.smtp.up();
  await env.channel.purgeQueue(DEAD_LETTER_QUEUE);
});

const publish = async (event: ShopEvent) => {
  env.channel.publish(EXCHANGE, event.type, toBuffer(event), { persistent: true, messageId: event.id, correlationId: event.correlationId });
  await env.channel.waitForConfirms();
};
const recipient = (e: ShopEvent) => ('customer' in e.data ? e.data.customer.email : e.data.email);
const record = (e: ShopEvent, channel: 'email' | 'sms' = 'email') => env.mongo.notifications.findOne({ eventId: e.id, channel }).lean();
const inStatus = (e: ShopEvent, status: string) =>
  until(async () => {
    const r = await record(e);
    return r?.status === status ? r : null;
  });
const depth = async (queue: string) => (await env.channel.checkQueue(queue)).messageCount;
const http = () => request(env.app.getHttpServer());
const as = async (role: 'admin' | 'customer', userId?: string) => `Bearer ${await env.token(role, userId)}`;

describe('events to messages', () => {
  it('sends the right Persian email for all six events, and SMS for two of them', async () => {
    const events = EVENT_TYPES.map((type) => makeEvent(type));
    await Promise.all(events.map(publish));
    for (const event of events) {
      const saved = await inStatus(event, 'SENT');
      expect(saved).toMatchObject({ template: TEMPLATE_BY_EVENT[event.type], attempts: 1, error: null, sentAt: expect.any(Date) });
      expect(saved).not.toHaveProperty('event');
      const mails = await env.mailsTo(recipient(event));
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({
        Subject: SUBJECTS[TEMPLATE_BY_EVENT[event.type]],
        From: { Name: 'بوک‌شاپ', Address: 'no-reply@bookshop.test' },
        MessageID: `${event.id}.email@bookshop`,
      });
      const { HTML, Text } = await env.mailBody(mails[0].ID);
      expect(HTML).toContain('dir="rtl"');
      expect(Text).toContain('Sara Ahmadi');
    }
    const sms = await until(async () => {
      const list = await env.mongo.notifications.find({ channel: 'sms', status: 'SENT', eventId: { $in: events.map((e) => e.id) } }).lean();
      return list.length === 2 && list;
    });
    expect(sms.map((s) => s.eventType).sort()).toEqual(['order.confirmed', 'order.shipped']);
    expect(sms[0]).toMatchObject({ recipient: '+989121234567', subject: null });
  });

  it('one event delivered several times at once sends one email', async () => {
    const event = makeEvent('order.delivered');
    await Promise.all([publish(event), publish(event), publish(event)]);
    await inStatus(event, 'SENT');
    await publish(event);
    // Copies that met a busy record come back through the retry queue: wait until all are gone.
    await until(async () => (await depth(QUEUE)) + (await depth(RETRY_QUEUE)) === 0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await env.mailsTo(recipient(event))).toHaveLength(1);
    expect(await env.mongo.notifications.countDocuments({ eventId: event.id })).toBe(1);
  });
});

describe('failures', () => {
  it('retries while SMTP is down and does not repeat the SMS', async () => {
    env.smtp.down();
    const event = makeEvent('order.confirmed');
    await publish(event);
    const waiting = await until(async () => {
      const r = await record(event);
      return r?.error ? r : null;
    });
    expect(waiting.status).toBe('RETRYING');
    env.smtp.up();
    expect((await inStatus(event, 'SENT')).attempts).toBeGreaterThan(1);
    expect(await env.mailsTo(recipient(event))).toHaveLength(1);
    expect(await record(event, 'sms')).toMatchObject({ status: 'SENT', attempts: 1 });
  });

  it('gives up after 5 attempts (FAILED + DLQ); an admin resend delivers it', async () => {
    env.smtp.down();
    const event = makeEvent('order.cancelled');
    await publish(event);
    const failed = await until(async () => {
      const r = await record(event);
      return r?.status === 'FAILED' ? r : null;
    }, 30_000);
    expect(failed.attempts).toBe(5);
    const dead = await until(() => env.channel.get(DEAD_LETTER_QUEUE, { noAck: true }));
    expect(JSON.parse(dead.content.toString())).toEqual(JSON.parse(JSON.stringify(event)));
    expect(dead.properties.headers).toMatchObject({ 'x-attempt': 5 });

    const url = `/admin/notifications/${failed._id}/resend`;
    // Still down: one more try, FAILED again.
    await http().post(url).set('Authorization', await as('admin')).expect(202);
    await until(async () => (await record(event))?.attempts === 6 && (await record(event))?.status === 'FAILED');

    env.smtp.up();
    const send = async () => http().post(url).set('Authorization', await as('admin'));
    // The breaker may still be open from the failures above.
    await until(async () => {
      if ((await record(event))?.status === 'FAILED') await send();
      return (await record(event))?.status === 'SENT';
    }, 30_000);
    expect(await env.mailsTo(recipient(event))).toHaveLength(1);

    const conflict = await send();
    expect(conflict.status).toBe(409);
    expect(conflict.body.type).toBe('https://bookshop.example/problems/notification-not-resendable');
  });

  it('sends unreadable messages straight to the DLQ and stores nothing', async () => {
    const before = await env.mongo.notifications.countDocuments();
    env.channel.publish(EXCHANGE, 'order.confirmed', Buffer.from('not json'), { messageId: 'broken' });
    const dead = await until(() => env.channel.get(DEAD_LETTER_QUEUE, { noAck: true }), 3000);
    expect(dead.content.toString()).toBe('not json');
    expect(dead.properties.headers!['x-death']![0]).toMatchObject({ queue: QUEUE, reason: 'rejected' });
    expect(await env.mongo.notifications.countDocuments()).toBe(before);
  });

  it('after a crash between claim and save, the lease expires and the message is sent', async () => {
    const event = makeEvent('user.registered');
    // What a crashed worker leaves behind: a claimed record and an unacknowledged message.
    await env.app.get(NotificationStore).claim(event, { channel: 'email', recipient: recipient(event), template: 'welcome', subject: 'x' });
    await publish(event);
    expect(await inStatus(event, 'SENT')).toMatchObject({ attempts: 2 });
    expect(await env.mailsTo(recipient(event))).toHaveLength(1);
  });

  it('reconnects after the broker drops the connection', async () => {
    const broker = env.app.get(BrokerService);
    // Kill only the service's connection: it is the one with a consumer.
    const { exitCode } = await env.rabbit.exec([
      'rabbitmqctl', 'eval',
      '[rabbit_networking:close_connection(element(2, lists:keyfind(connection, 1, rabbit_channel:info(proplists:get_value(channel_pid, C), [connection]))), "test") || C <- rabbit_amqqueue:consumers_all(<<"/">>)].',
    ]);
    expect(exitCode).toBe(0);
    await until(() => !broker.isConnected());
    await http().get('/health/ready').expect(503);
    await until(() => broker.isConnected());
    const event = makeEvent('user.registered');
    await publish(event);
    await inStatus(event, 'SENT');
    await http().get('/health/ready').expect(200, { status: 'ok', checks: { mongo: 'up', rabbitmq: 'up' } });
  });

  it('refuses to publish to a queue that does not exist instead of losing the message', async () => {
    const send = env.app.get(BrokerService).sendToQueue('missing.q', Buffer.from('{}'), { messageId: uuidv7() });
    await expect(send).rejects.toThrow('does not exist');
  });
});

describe('API', () => {
  it('a customer sees only their own notifications, without internal fields', async () => {
    const other = uuidv7();
    const event = makeEvent('user.registered', { userId: other });
    await publish(event);
    await inStatus(event, 'SENT');
    const mine = await http().get('/notifications/me').set('Authorization', await as('customer', other)).expect(200);
    expect(mine.body).toMatchObject({ page: 1, limit: 20, total: 1, items: [{ eventId: event.id, userId: other, status: 'SENT', orderId: null }] });
    expect(mine.body.items[0]).not.toHaveProperty('event');
    expect(mine.body.items[0]).not.toHaveProperty('lockedUntil');
    const theirs = await http().get('/notifications/me?limit=100').set('Authorization', await as('customer')).expect(200);
    expect(theirs.body.items.every((n: { userId: string }) => n.userId === USER_ID)).toBe(true);
  });

  it('needs a token, and the admin role for admin endpoints', async () => {
    await http().get('/notifications/me').expect(401).expect('Content-Type', /problem\+json/);
    const customer = await as('customer');
    await http().get('/admin/notifications').set('Authorization', customer).expect(403);
    await http().post(`/admin/notifications/${uuidv7()}/resend`).set('Authorization', customer).expect(403);
  });

  it('filters the admin list and validates the query', async () => {
    const admin = await as('admin');
    const list = await http().get('/admin/notifications?channel=sms&status=SENT&eventType=order.shipped').set('Authorization', admin).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0]).toMatchObject({ channel: 'sms', eventType: 'order.shipped' });
    const bad = await http().get('/admin/notifications?status=LOST&userId=x&limit=500').set('Authorization', admin).expect(422);
    expect(bad.body.errors.map((e: { field: string; code: string }) => [e.field, e.code])).toEqual(
      expect.arrayContaining([['status', 'invalid_value'], ['userId', 'invalid_format'], ['limit', 'too_large']]),
    );
  });

  it('resend: 404 for an unknown ID, 422 for a malformed one', async () => {
    const admin = await as('admin');
    await http().post(`/admin/notifications/${uuidv7()}/resend`).set('Authorization', admin).expect(404);
    await http().post('/admin/notifications/nope/resend').set('Authorization', admin).expect(422);
  });

  it('exposes the metrics', async () => {
    const { text } = await http().get('/metrics').expect(200);
    for (const name of ['events_consumed_total', 'notifications_total', 'notification_send_duration_seconds_bucket', 'circuit_breaker_state']) {
      expect(text).toContain(name);
    }
    expect(text).toMatch(/notifications_total\{channel="email",template="order-cancelled",result="failed"/);
  });

  it('creates the unique and 90-day TTL indexes', async () => {
    const indexes = await env.mongo.notifications.collection.indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { eventId: 1, channel: 1 }, unique: true }),
        expect.objectContaining({ key: { createdAt: 1 }, expireAfterSeconds: 7_776_000 }),
      ]),
    );
  });
});

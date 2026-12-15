import { EventEmitter } from 'node:events';
import { MetricsService } from '../common/metrics/metrics.service';
import { AppConfig } from '../config/config';
import { EXCHANGE, EventPublisher } from './event-publisher.service';
import { uuidv7 } from './uuidv7';

const mockConnect = jest.fn();
jest.mock('amqplib', () => ({ connect: (...args: unknown[]) => mockConnect(...args) }));

const config = { serviceName: 'order-service', rabbitmqUrl: 'amqp://localhost' } as AppConfig;
const envelope = { id: uuidv7(), type: 'order.confirmed', source: 'order-service', time: new Date().toISOString(), correlationId: 'req-9', data: { userId: 'u1' } };
const flush = () => new Promise((r) => setImmediate(r));

function fakeBroker(confirm: () => Promise<void> = async () => undefined) {
  const channel = Object.assign(new EventEmitter(), {
    assertQueue: jest.fn(), bindQueue: jest.fn(),
    assertExchange: jest.fn().mockResolvedValue({}),
    publish: jest.fn().mockReturnValue(true),
    waitForConfirms: jest.fn(confirm),
  });
  const connection = Object.assign(new EventEmitter(), {
    createConfirmChannel: jest.fn().mockResolvedValue(channel),
    close: jest.fn().mockResolvedValue(undefined),
  });
  return { channel, connection };
}

describe('EventPublisher', () => {
  let metrics: MetricsService;
  beforeEach(() => {
    jest.useRealTimers();
    mockConnect.mockReset();
    metrics = new MetricsService();
  });

  async function counter(name: string): Promise<number> {
    const m = await metrics.registry.getSingleMetric(name)?.get();
    return m?.values.reduce((s, v) => s + v.value, 0) ?? 0;
  }

  it('publishes a CloudEvents envelope with confirms', async () => {
    const { channel, connection } = fakeBroker();
    mockConnect.mockResolvedValue(connection);
    const pub = new EventPublisher(config, metrics);
    pub.onModuleInit();
    await flush();
    expect(pub.isConnected()).toBe(true);
    expect(channel.assertExchange).toHaveBeenCalledWith(EXCHANGE, 'topic', { durable: true });

    await expect(pub.publish(envelope)).resolves.toBe(true);
    const [exchange, key, buf, opts] = channel.publish.mock.calls[0];
    const event = JSON.parse(buf.toString());
    expect([exchange, key]).toEqual([EXCHANGE, 'order.confirmed']);
    expect(event).toMatchObject({ type: 'order.confirmed', source: 'order-service', correlationId: 'req-9', data: { userId: 'u1' } });
    expect(event).toEqual(envelope);
    expect(event.time).toMatch(/Z$/);
    expect(opts).toMatchObject({ persistent: true, messageId: event.id, type: 'order.confirmed', contentType: 'application/json' });
    expect(await counter('events_published_total')).toBe(1);
    await pub.onModuleDestroy();
    expect(connection.close).toHaveBeenCalled();
  });

  it('never throws when the broker is down, counts the failure and retries later', async () => {
    jest.useFakeTimers();
    mockConnect.mockRejectedValue(new Error('ECONNREFUSED'));
    const pub = new EventPublisher(config, metrics);
    pub.onModuleInit();
    await Promise.resolve();
    await Promise.resolve();
    expect(pub.isConnected()).toBe(false);
    await expect(pub.publish(envelope)).resolves.toBe(false);
    expect(await counter('events_publish_failed_total')).toBe(1);

    const { connection } = fakeBroker();
    mockConnect.mockResolvedValue(connection);
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockConnect).toHaveBeenCalledTimes(2);
    expect(pub.isConnected()).toBe(true);

    connection.emit('close');
    expect(pub.isConnected()).toBe(false);
    await jest.advanceTimersByTimeAsync(1000);
    expect(mockConnect).toHaveBeenCalledTimes(3);
    await pub.onModuleDestroy();
  });

  it('reports a failed confirm as not published', async () => {
    const { connection } = fakeBroker(async () => {
      throw new Error('nack');
    });
    mockConnect.mockResolvedValue(connection);
    const pub = new EventPublisher(config, metrics);
    pub.onModuleInit();
    await flush();
    await expect(pub.publish(envelope)).resolves.toBe(false);
    expect(await counter('events_publish_failed_total')).toBe(1);
    await pub.onModuleDestroy();
  });
});

describe('uuidv7', () => {
  it('is a version-7 UUID that sorts by time', () => {
    const a = uuidv7(1_700_000_000_000);
    const b = uuidv7(1_700_000_000_001);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a < b).toBe(true);
  });
});

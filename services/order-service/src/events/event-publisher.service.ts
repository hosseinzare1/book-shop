import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ChannelModel, ConfirmChannel, connect } from 'amqplib';
import { APP_CONFIG, AppConfig } from '../config/config';
import { MetricsService } from '../common/metrics/metrics.service';

export const EXCHANGE = 'bookshop.events';
const CONFIRM_TIMEOUT_MS = 3000;
const MAX_RECONNECT_DELAY_MS = 30_000;

/** CloudEvents-style envelope (docs/api/asyncapi.yaml#/components/schemas/Envelope). */
export interface EventEnvelope<T> {
  id: string;
  type: string;
  source: string;
  time: string;
  correlationId: string;
  data: T;
}

/** Publish the stored envelope unchanged. On failure the relay retains the row. */
@Injectable()
export class EventPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EventPublisher.name);
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private attempt = 0;
  private closing = false;
  private readonly published;
  private readonly failed;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    metrics: MetricsService,
  ) {
    this.published = metrics.counter('events_published_total', 'Events confirmed by RabbitMQ.', ['type']);
    this.failed = metrics.counter('events_publish_failed_total', 'Events that could not be published.', ['type']);
  }

  onModuleInit(): void {
    void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.closing = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    await this.connection?.close().catch(() => undefined);
  }

  isConnected(): boolean {
    return this.channel !== null;
  }

  async publish(event: EventEnvelope<unknown>): Promise<boolean> {
    const { type, correlationId } = event;
    const log = { eventId: event.id, eventType: type, correlationId };
    const channel = this.channel;
    if (!channel) {
      this.failed.inc({ type });
      this.logger.warn(log, 'event not published: broker unavailable');
      return false;
    }
    try {
      channel.publish(EXCHANGE, type, Buffer.from(JSON.stringify(event)), {
        persistent: true,
        contentType: 'application/json',
        contentEncoding: 'utf-8',
        messageId: event.id,
        type,
        timestamp: Math.floor(Date.now() / 1000),
        appId: this.config.serviceName,
        correlationId,
      });
      await withTimeout(channel.waitForConfirms(), CONFIRM_TIMEOUT_MS);
      this.published.inc({ type });
      this.logger.log(log, 'event published');
      return true;
    } catch (e) {
      this.failed.inc({ type });
      this.logger.warn({ ...log, err: { type: (e as Error).name, message: (e as Error).message } }, 'event not published');
      return false;
    }
  }

  private async connect(): Promise<void> {
    if (this.closing) return;
    try {
      const connection = await connect(this.config.rabbitmqUrl, { timeout: 3000 });
      const channel = await connection.createConfirmChannel();
      connection.on('error', (e: Error) => this.logger.warn({ err: { type: e.name, message: e.message } }, 'amqp error'));
      connection.on('close', () => this.onDisconnect());
      channel.on('error', (e: Error) => this.logger.warn({ err: { type: e.name, message: e.message } }, 'amqp channel error'));
      channel.on('close', () => {
        if (this.channel === channel) {
          this.channel = null;
          void connection.close().catch(() => undefined);
        }
      });
      try {
        await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
        // A broker can confirm an unroutable message. Bind before the very first publish.
        await channel.assertQueue('notification.q', { durable: true, arguments: {
          'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': 'notification.dlq',
        } });
        await channel.bindQueue('notification.q', EXCHANGE, 'order.*');
        if (this.closing) return await connection.close();
      } catch (error) {
        await connection.close().catch(() => undefined);
        throw error;
      }
      this.connection = connection;
      this.channel = channel;
      this.attempt = 0;
      this.logger.log('connected to RabbitMQ');
    } catch (e) {
      this.logger.warn({ err: { type: (e as Error).name, message: (e as Error).message } }, 'RabbitMQ unavailable');
      this.scheduleReconnect();
    }
  }

  private onDisconnect(): void {
    this.channel = null;
    this.connection = null;
    if (!this.closing) {
      this.logger.warn('RabbitMQ connection closed');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closing || this.reconnectTimer) return;
    const delay = Math.min(1000 * 2 ** this.attempt, MAX_RECONNECT_DELAY_MS);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
    this.reconnectTimer.unref();
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no publisher confirm within ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

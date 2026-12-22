import { Inject, Injectable, Logger } from '@nestjs/common';
import { ChannelModel, ConfirmChannel, ConsumeMessage, Options, connect } from 'amqplib';
import { APP_CONFIG, AppConfig } from '../config/config';

export const EXCHANGE = 'bookshop.events';
export const QUEUE = 'notification.q';
export const RETRY_QUEUE = 'notification.retry';
export const DEAD_LETTER_QUEUE = 'notification.dlq';
const PREFETCH = 10;
const CONFIRM_TIMEOUT_MS = 5000;
const REQUEUE_PAUSE_MS = 1000;
const MAX_RECONNECT_DELAY_MS = 30_000;

/** What to do with the message after handling it. */
export type Verdict = 'ack' | 'reject';
export type MessageHandler = (message: ConsumeMessage) => Promise<Verdict>;

/**
 * One RabbitMQ connection: declares the topology, consumes notification.q and publishes with
 * confirms. Reconnects with exponential backoff, so a broker restart needs no service restart.
 */
@Injectable()
export class BrokerService {
  private readonly logger = new Logger(BrokerService.name);
  private connection: ChannelModel | null = null;
  private channel: ConfirmChannel | null = null;
  private consumerTag: string | null = null;
  private handler: MessageHandler | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private attempt = 0;
  private closing = false;
  private readonly inFlight = new Set<Promise<void>>();
  /** Message IDs the broker returned because no queue took them. */
  private readonly returned = new Set<string>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Connect in the background and keep consuming until `stop()`. */
  start(handler: MessageHandler): void {
    this.handler = handler;
    void this.connect();
  }

  /** Stop taking messages, let the current ones finish, then disconnect. */
  async stop(): Promise<void> {
    this.closing = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.channel && this.consumerTag) await this.channel.cancel(this.consumerTag).catch(() => undefined);
    await Promise.all(this.inFlight);
    await this.connection?.close().catch(() => undefined);
  }

  isConnected(): boolean {
    return this.channel !== null;
  }

  /** Put a message in one of our queues. Resolves only when the broker has stored it. */
  async sendToQueue(queue: string, content: Buffer, options: Options.Publish & { messageId: string }): Promise<void> {
    const channel = this.channel;
    if (!channel) throw new Error('RabbitMQ is not connected');
    const { messageId } = options;
    this.returned.delete(messageId);
    let timer: NodeJS.Timeout | undefined;
    try {
      await new Promise<void>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`no publisher confirm within ${CONFIRM_TIMEOUT_MS} ms`)), CONFIRM_TIMEOUT_MS);
        // `mandatory`: without it the broker confirms (and drops) a message for a missing queue.
        channel.publish('', queue, content, { ...options, persistent: true, mandatory: true }, (err: Error | null) =>
          err ? reject(err) : resolve(),
        );
      });
      if (this.returned.has(messageId)) throw new Error(`queue ${queue} does not exist`);
    } finally {
      clearTimeout(timer);
      this.returned.delete(messageId);
    }
  }

  private async connect(): Promise<void> {
    if (this.closing) return;
    let connection: ChannelModel | undefined;
    try {
      connection = await connect(this.config.rabbitmqUrl, { timeout: 3000 });
      const opened = connection;
      connection.on('error', (e: Error) => this.logger.warn({ err: describe(e) }, 'amqp error'));
      connection.on('close', () => this.onDisconnect(opened));
      const channel = await connection.createConfirmChannel();
      channel.on('error', (e: Error) => this.logger.error({ err: describe(e) }, 'amqp channel error'));
      channel.on('close', () => void opened.close().catch(() => undefined));
      channel.on('return', (msg: { properties: { messageId?: string } }) => {
        if (msg.properties.messageId) this.returned.add(msg.properties.messageId);
      });

      await this.declareTopology(channel);
      await channel.prefetch(PREFETCH);
      if (this.closing) return await connection.close();
      this.connection = connection;
      this.channel = channel;
      const { consumerTag } = await channel.consume(QUEUE, (msg) => this.onMessage(channel, msg));
      this.consumerTag = consumerTag;
      this.attempt = 0;
      this.logger.log({ queue: QUEUE }, 'consuming from RabbitMQ');
    } catch (e) {
      this.logger.warn({ err: describe(e as Error) }, 'RabbitMQ unavailable');
      this.channel = null;
      this.connection = null;
      await connection?.close().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  /**
   * docs/api/asyncapi.yaml. Order Service declares the exchange and notification.q too, with the
   * SAME arguments: RabbitMQ refuses a second declaration that differs. The DLQ comes first,
   * because a rejected message is dropped silently if its dead-letter queue does not exist.
   */
  private async declareTopology(channel: ConfirmChannel): Promise<void> {
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
    await channel.assertQueue(QUEUE, {
      durable: true,
      arguments: { 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': DEAD_LETTER_QUEUE },
    });
    await channel.assertQueue(RETRY_QUEUE, {
      durable: true,
      arguments: { 'x-message-ttl': this.config.retryDelayMs, 'x-dead-letter-exchange': '', 'x-dead-letter-routing-key': QUEUE },
    });
    await channel.bindQueue(QUEUE, EXCHANGE, 'order.*');
    await channel.bindQueue(QUEUE, EXCHANGE, 'user.registered');
  }

  private onMessage(channel: ConfirmChannel, message: ConsumeMessage | null): void {
    if (!message) {
      // The broker cancelled the consumer (queue deleted): reconnect and declare it again.
      void this.connection?.close().catch(() => undefined);
      return;
    }
    const work = this.settle(channel, message).finally(() => this.inFlight.delete(work));
    this.inFlight.add(work);
  }

  private async settle(channel: ConfirmChannel, message: ConsumeMessage): Promise<void> {
    try {
      const verdict = await this.handler!(message);
      if (verdict === 'ack') channel.ack(message);
      else channel.nack(message, false, false);
    } catch (e) {
      // The result is stored nowhere, so the message must stay in the queue. Pause to avoid a hot loop.
      this.logger.error({ err: describe(e as Error) }, 'message not settled, returning it to the queue');
      await new Promise((resolve) => setTimeout(resolve, REQUEUE_PAUSE_MS));
      try {
        channel.nack(message, false, true);
      } catch {
        // The channel is gone: the broker has already put the message back.
      }
    }
  }

  private onDisconnect(connection: ChannelModel): void {
    if (this.connection !== connection) return;
    this.channel = null;
    this.connection = null;
    this.consumerTag = null;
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

function describe(e: Error): { type: string; message: string } {
  return { type: e.name, message: e.message };
}

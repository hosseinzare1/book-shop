import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import type { ConsumeMessage } from 'amqplib';
import { BrokerService, DEAD_LETTER_QUEUE, RETRY_QUEUE, Verdict } from '../broker/broker.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { ShopEvent, parseEvent } from '../events/event';
import { MAX_ATTEMPTS, NotificationSender, Result } from './notification.sender';

export const ATTEMPT_HEADER = 'x-attempt';

export type Route = { action: 'finish' } | { action: 'retry'; attempt: number } | { action: 'dead-letter' };

/** Where a message goes after one attempt (docs/architecture/sequences.md, section 6). */
export function route(results: Result[], attempt: number): Route {
  const failed = results.includes('failed');
  // Below the limit a failure costs an attempt. Being postponed never does.
  if (failed && attempt < MAX_ATTEMPTS) return { action: 'retry', attempt: attempt + 1 };
  if (results.includes('postponed')) return { action: 'retry', attempt };
  return failed ? { action: 'dead-letter' } : { action: 'finish' };
}

export function attemptOf(headers: Record<string, unknown> | undefined): number {
  const value = Number(headers?.[ATTEMPT_HEADER]);
  return Number.isInteger(value) && value >= 1 ? Math.min(value, MAX_ATTEMPTS) : 1;
}

/**
 * Consumes notification.q. The original message is acknowledged only after the result is saved
 * AND, for a retry or the DLQ, after the broker has confirmed the copy. If anything in between
 * fails, `handle` throws and the broker service gives the message back to the queue.
 */
@Injectable()
export class EventConsumer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EventConsumer.name);
  private readonly consumed;

  constructor(
    private readonly broker: BrokerService,
    private readonly sender: NotificationSender,
    metrics: MetricsService,
  ) {
    this.consumed = metrics.counter('events_consumed_total', 'Messages taken from notification.q, by event type and outcome.', [
      'type',
      'outcome',
    ]);
  }

  onApplicationBootstrap(): void {
    this.broker.start((message) => this.handle(message));
  }

  async onModuleDestroy(): Promise<void> {
    await this.broker.stop();
  }

  async handle(message: ConsumeMessage): Promise<Verdict> {
    let event: ShopEvent;
    try {
      event = parseEvent(message.content);
    } catch (e) {
      // Rejected without requeue: RabbitMQ moves it to notification.dlq itself.
      this.consumed.inc({ type: 'unknown', outcome: 'unreadable' });
      const id = message.properties.correlationId as string | undefined;
      this.logger.error(
        { requestId: id, correlationId: id, messageId: message.properties.messageId, err: { type: 'UnreadableEvent', message: (e as Error).message } },
        'unreadable message sent to the dead-letter queue',
      );
      return 'reject';
    }

    const attempt = attemptOf(message.properties.headers);
    const next = route(await this.sender.deliver(event, attempt), attempt);
    const log = { requestId: event.correlationId, correlationId: event.correlationId, eventId: event.id, eventType: event.type, attempt };

    if (next.action === 'retry') {
      await this.copyTo(RETRY_QUEUE, message, event, next.attempt);
      this.logger.warn({ ...log, nextAttempt: next.attempt }, 'retry scheduled');
    } else if (next.action === 'dead-letter') {
      await this.copyTo(DEAD_LETTER_QUEUE, message, event, attempt);
      this.logger.error(log, 'gave up, message moved to the dead-letter queue');
    }
    this.consumed.inc({ type: event.type, outcome: next.action });
    return 'ack';
  }

  private copyTo(queue: string, message: ConsumeMessage, event: ShopEvent, attempt: number): Promise<void> {
    const { contentType, contentEncoding, type, timestamp, appId, correlationId } = message.properties;
    // The body stays byte for byte the same. Broker headers such as x-death are not copied.
    return this.broker.sendToQueue(queue, message.content, {
      contentType,
      contentEncoding,
      type,
      timestamp,
      appId,
      correlationId,
      messageId: event.id,
      headers: { [ATTEMPT_HEADER]: attempt, 'x-request-id': event.correlationId },
    });
  }
}

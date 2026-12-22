import { Logger } from '@nestjs/common';
import type { ConsumeMessage } from 'amqplib';
import { makeEvent, toBuffer } from '../../test/helpers/events';
import { BrokerService, DEAD_LETTER_QUEUE, RETRY_QUEUE } from '../broker/broker.service';
import { MetricsService } from '../common/metrics/metrics.service';
import { EventConsumer, attemptOf, route } from './event.consumer';
import { NotificationSender, Result } from './notification.sender';

beforeAll(() => Logger.overrideLogger(false));

const message = (content: Buffer, headers = {}) =>
  ({ content, properties: { headers, messageId: 'm1', correlationId: 'c1', contentType: 'application/json' } }) as unknown as ConsumeMessage;

function setup(results: Result[]) {
  const sendToQueue = jest.fn().mockResolvedValue(undefined);
  const deliver = jest.fn().mockResolvedValue(results);
  const metrics = new MetricsService();
  const consumer = new EventConsumer({ sendToQueue } as unknown as BrokerService, { deliver } as unknown as NotificationSender, metrics);
  return { consumer, sendToQueue, deliver, metrics };
}

describe('route', () => {
  it.each<[Result[], number, object]>([
    [['done', 'done'], 1, { action: 'finish' }],
    [['done', 'failed'], 1, { action: 'retry', attempt: 2 }],
    [['failed'], 4, { action: 'retry', attempt: 5 }],
    [['failed'], 5, { action: 'dead-letter' }],
    [['postponed'], 2, { action: 'retry', attempt: 2 }],
    [['failed', 'postponed'], 2, { action: 'retry', attempt: 3 }],
    // The other channel still has to be sent before the message may go to the DLQ.
    [['failed', 'postponed'], 5, { action: 'retry', attempt: 5 }],
  ])('%j on attempt %i -> %j', (results, attempt, expected) => {
    expect(route(results, attempt)).toEqual(expected);
  });
});

describe('attemptOf', () => {
  it('reads x-attempt, 1 when missing or nonsense', () => {
    expect([undefined, {}, { 'x-attempt': 'x' }, { 'x-attempt': 0 }].map(attemptOf)).toEqual([1, 1, 1, 1]);
    expect(attemptOf({ 'x-attempt': 3 })).toBe(3);
    expect(attemptOf({ 'x-attempt': 99 })).toBe(5);
  });
});

describe('EventConsumer.handle', () => {
  const event = makeEvent('order.confirmed');

  it('acks a finished message without publishing', async () => {
    const { consumer, sendToQueue } = setup(['done']);
    await expect(consumer.handle(message(toBuffer(event)))).resolves.toBe('ack');
    expect(sendToQueue).not.toHaveBeenCalled();
  });

  it('copies a failed message, unchanged, to the retry queue with the next attempt', async () => {
    const { consumer, sendToQueue, metrics } = setup(['failed']);
    const original = message(toBuffer(event), { 'x-attempt': 2, 'x-death': [{ count: 1 }] });
    await expect(consumer.handle(original)).resolves.toBe('ack');
    const [queue, content, options] = sendToQueue.mock.calls[0];
    expect(queue).toBe(RETRY_QUEUE);
    expect(content).toBe(original.content);
    expect(options).toMatchObject({ messageId: event.id, headers: { 'x-attempt': 3, 'x-request-id': event.correlationId } });
    expect(options.headers).not.toHaveProperty('x-death');
    expect(await metrics.registry.metrics()).toMatch(/events_consumed_total\{type="order.confirmed",outcome="retry".*\} 1/);
  });

  it('dead-letters after the fifth failure', async () => {
    const { consumer, sendToQueue } = setup(['failed']);
    await expect(consumer.handle(message(toBuffer(event), { 'x-attempt': 5 }))).resolves.toBe('ack');
    expect(sendToQueue.mock.calls[0][0]).toBe(DEAD_LETTER_QUEUE);
  });

  it('does not ack when the broker did not confirm the copy', async () => {
    const { consumer, sendToQueue } = setup(['failed']);
    sendToQueue.mockRejectedValue(new Error('no confirm'));
    await expect(consumer.handle(message(toBuffer(event)))).rejects.toThrow('no confirm');
  });

  it('rejects an unreadable message at once', async () => {
    const { consumer, deliver } = setup(['done']);
    await expect(consumer.handle(message(Buffer.from('oops')))).resolves.toBe('reject');
    expect(deliver).not.toHaveBeenCalled();
  });
});

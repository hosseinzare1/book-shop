import { Injectable, Logger } from '@nestjs/common';
import { EmailChannel } from '../channels/email.channel';
import { SmsProvider } from '../channels/sms.provider';
import { MetricsService } from '../common/metrics/metrics.service';
import { ShopEvent } from '../events/event';
import { isMongoUnavailable } from '../mongo/mongo.service';
import { TEMPLATE_BY_EVENT, TemplatesService } from '../templates/templates.service';
import { Draft, NotificationStore } from './notification.store';

export const MAX_ATTEMPTS = 5;
const SAVE_TRIES = 3;
const SAVE_PAUSE_MS = 300;

/**
 * Result of one channel:
 * - done: sent now or earlier;
 * - failed: this attempt failed (or an earlier one gave up);
 * - postponed: not our turn or MongoDB is down. Try again later without using up an attempt.
 */
export type Result = 'done' | 'failed' | 'postponed';

interface Outgoing extends Draft {
  send: () => Promise<void>;
}

/** Sends the email and SMS of one event, each at most once per successful save. */
@Injectable()
export class NotificationSender {
  private readonly logger = new Logger(NotificationSender.name);
  private readonly outcomes;
  private readonly duration;

  constructor(
    private readonly store: NotificationStore,
    private readonly templates: TemplatesService,
    private readonly email: EmailChannel,
    private readonly sms: SmsProvider,
    metrics: MetricsService,
  ) {
    this.outcomes = metrics.counter('notifications_total', 'Send attempts by result: sent, retrying, failed (gave up).', [
      'channel',
      'template',
      'result',
    ]);
    this.duration = metrics.histogram(
      'notification_send_duration_seconds',
      'Time to hand one message to the provider.',
      ['channel', 'result'],
      [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    );
  }

  deliver(event: ShopEvent, attempt: number): Promise<Result[]> {
    return Promise.all(this.outgoing(event).map((o) => this.deliverOne(event, o, attempt)));
  }

  private outgoing(event: ShopEvent): Outgoing[] {
    const template = TEMPLATE_BY_EVENT[event.type];
    const { email: to, phone } = 'customer' in event.data ? event.data.customer : event.data;
    const email = this.templates.email(event);
    const list: Outgoing[] = [
      { channel: 'email', recipient: to, template, subject: email.subject, send: () => this.email.send(to, email, event.id) },
    ];
    const text = this.templates.sms(event);
    if (text && phone) list.push({ channel: 'sms', recipient: phone, template, subject: null, send: () => this.sms.send(phone, text) });
    return list;
  }

  private async deliverOne(event: ShopEvent, { send, ...draft }: Outgoing, attempt: number): Promise<Result> {
    const { channel, template } = draft;
    const log = {
      requestId: event.correlationId,
      correlationId: event.correlationId,
      eventId: event.id,
      eventType: event.type,
      userId: event.data.userId,
      ...('orderId' in event.data && { orderId: event.data.orderId }),
      channel,
      attempt,
    };
    try {
      const claim = await this.store.claim(event, draft);
      if (claim.state === 'SENT') {
        this.logger.log(log, 'already sent, skipped');
        return 'done';
      }
      if (claim.state !== 'claimed') return claim.state === 'FAILED' ? 'failed' : 'postponed';

      const started = process.hrtime.bigint();
      const seconds = () => Number(process.hrtime.bigint() - started) / 1e9;
      try {
        await send();
      } catch (e) {
        const error = e as Error;
        const status = attempt >= MAX_ATTEMPTS ? 'FAILED' : 'RETRYING';
        this.duration.observe({ channel, result: 'error' }, seconds());
        await this.save(() => this.store.markNotSent(claim.id, status, redact(error.message)));
        this.outcomes.inc({ channel, template, result: status === 'FAILED' ? 'failed' : 'retrying' });
        this.logger.warn({ ...log, notificationId: claim.id, err: { type: error.name, message: redact(error.message) } }, 'send failed');
        return 'failed';
      }
      const durationMs = Math.round(seconds() * 1000);
      this.duration.observe({ channel, result: 'ok' }, durationMs / 1000);
      await this.save(() => this.store.markSent(claim.id));
      this.outcomes.inc({ channel, template, result: 'sent' });
      this.logger.log({ ...log, notificationId: claim.id, durationMs }, 'notification sent');
      return 'done';
    } catch (e) {
      const error = e as Error;
      this.logger.error({ ...log, err: { type: error.name, message: redact(error.message) } }, 'notification not saved');
      return isMongoUnavailable(e) ? 'postponed' : 'failed';
    }
  }

  /** The message is out already, so try hard to record that: losing the record means a duplicate. */
  private async save(write: () => Promise<void>): Promise<void> {
    for (let tries = 1; ; tries++) {
      try {
        return await write();
      } catch (e) {
        if (tries >= SAVE_TRIES) throw e;
        await new Promise((resolve) => setTimeout(resolve, SAVE_PAUSE_MS));
      }
    }
  }
}

/** SMTP and database errors often repeat the address: keep personal data out of logs. */
export function redact(message: string): string {
  return message
    .replace(/[^\s@<>,;:"']+@[^\s@<>,;:"']+/g, '[email]')
    .replace(/\+?\d{10,}/g, '[phone]')
    .slice(0, 300);
}

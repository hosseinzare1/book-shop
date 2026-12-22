import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/config';
import { EventType, ShopEvent } from '../events/event';
import { uuidv7 } from '../ids/uuidv7';
import { MongoService, isDuplicateKey } from '../mongo/mongo.service';
import { Channel, NotificationDoc, NotificationStatus, TemplateName } from '../mongo/schemas';

export type Draft = Pick<NotificationDoc, 'channel' | 'recipient' | 'subject'> & { template: TemplateName };

/** `claimed`: we own it, send it. `busy`: another worker owns it now. SENT / FAILED: finished. */
export type Claim = { state: 'claimed'; id: string } | { state: 'busy' | 'SENT' | 'FAILED' };

/** Without the internal fields. */
export type PublicNotification = Omit<NotificationDoc, 'event' | 'lockedUntil'>;

export interface ListFilter {
  userId?: string;
  status?: NotificationStatus;
  channel?: Channel;
  eventType?: EventType;
}

/** Reads and writes of notification_db. Every state change is one atomic single-document update. */
@Injectable()
export class NotificationStore {
  constructor(
    private readonly mongo: MongoService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Take the exclusive right to send one notification (ADR-0017). The unique index on
   * (eventId, channel) lets only one worker insert, and the lease lets only one take over
   * later. A crashed worker's lease simply expires.
   */
  async claim(event: ShopEvent, draft: Draft): Promise<Claim> {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + this.config.sendLeaseMs);
    const key = { eventId: event.id, channel: draft.channel };

    const free = { $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] };
    const taken = await this.mongo.notifications
      .findOneAndUpdate({ ...key, status: 'RETRYING', ...free }, { $set: { lockedUntil }, $inc: { attempts: 1 } })
      .lean();
    if (taken) return { state: 'claimed', id: taken._id };

    try {
      const id = uuidv7();
      await this.mongo.notifications.create({
        _id: id,
        ...draft,
        eventId: event.id,
        eventType: event.type,
        userId: event.data.userId,
        orderId: 'orderId' in event.data ? event.data.orderId : null,
        status: 'RETRYING',
        attempts: 1,
        lockedUntil,
        event,
      });
      return { state: 'claimed', id };
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
    }
    const existing = await this.mongo.notifications.findOne(key).lean();
    return { state: !existing || existing.status === 'RETRYING' ? 'busy' : existing.status };
  }

  async markSent(id: string): Promise<void> {
    await this.mongo.notifications.updateOne(
      { _id: id },
      { $set: { status: 'SENT', sentAt: new Date(), error: null, lockedUntil: null }, $unset: { event: 1 } },
    );
  }

  /** Never overwrites SENT: a slow worker may report its failure after another one succeeded. */
  async markNotSent(id: string, status: 'RETRYING' | 'FAILED', error: string): Promise<void> {
    await this.mongo.notifications.updateOne({ _id: id, status: 'RETRYING' }, { $set: { status, error, lockedUntil: null } });
  }

  /** FAILED -> RETRYING. Null if it is not FAILED, so two clicks cannot start two resends. */
  startResend(id: string): Promise<NotificationDoc | null> {
    return this.mongo.notifications
      .findOneAndUpdate({ _id: id, status: 'FAILED' }, { $set: { status: 'RETRYING', lockedUntil: null } }, { returnDocument: 'after' })
      .lean();
  }

  async exists(id: string): Promise<boolean> {
    return (await this.mongo.notifications.exists({ _id: id })) !== null;
  }

  async list(filter: ListFilter, page: number, limit: number): Promise<{ items: PublicNotification[]; total: number }> {
    const where = Object.fromEntries(Object.entries(filter).filter(([, v]) => v !== undefined));
    const [items, total] = await Promise.all([
      this.mongo.notifications
        .find(where, { event: 0, lockedUntil: 0 })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.mongo.notifications.countDocuments(where),
    ]);
    return { items, total };
  }
}

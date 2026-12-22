import { Schema } from 'mongoose';
import { EVENT_TYPES, EventType, ShopEvent } from '../events/event';

/** notification_db (docs/database/mongodb.md#notification_db). */
export const CHANNELS = ['email', 'sms'] as const;
export type Channel = (typeof CHANNELS)[number];

export const STATUSES = ['SENT', 'RETRYING', 'FAILED'] as const;
export type NotificationStatus = (typeof STATUSES)[number];

export const TEMPLATES = ['welcome', 'order-confirmed', 'order-payment-failed', 'order-shipped', 'order-delivered', 'order-cancelled'] as const;
export type TemplateName = (typeof TEMPLATES)[number];

export interface NotificationDoc {
  _id: string;
  eventId: string;
  eventType: EventType;
  userId: string;
  orderId: string | null;
  channel: Channel;
  recipient: string;
  template: TemplateName;
  subject: string | null;
  status: NotificationStatus;
  attempts: number;
  error: string | null;
  sentAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  /** Internal: until when one worker owns this notification. Null = free. */
  lockedUntil: Date | null;
  /** Internal: the event, so that an admin can resend. Removed once the notification is SENT. */
  event?: ShopEvent;
}

const TTL_SECONDS = 90 * 24 * 60 * 60;

export const NotificationSchema = new Schema<NotificationDoc>(
  {
    _id: { type: String, required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, required: true, enum: EVENT_TYPES },
    userId: { type: String, required: true },
    orderId: { type: String, default: null },
    channel: { type: String, required: true, enum: CHANNELS },
    recipient: { type: String, required: true },
    template: { type: String, required: true, enum: TEMPLATES },
    subject: { type: String, default: null },
    status: { type: String, required: true, enum: STATUSES },
    attempts: { type: Number, required: true, min: 1 },
    error: { type: String, default: null },
    sentAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
    event: { type: Schema.Types.Mixed },
  },
  // The collection is created explicitly by MongoService, not by Mongoose.
  { versionKey: false, timestamps: true, autoCreate: false, autoIndex: false },
);

NotificationSchema.index({ eventId: 1, channel: 1 }, { unique: true, name: 'event_channel_unique' });
NotificationSchema.index({ userId: 1, createdAt: -1 }, { name: 'user_created' });
NotificationSchema.index({ status: 1, channel: 1, createdAt: -1 }, { name: 'status_channel_created' });
NotificationSchema.index({ createdAt: 1 }, { name: 'ttl_90_days', expireAfterSeconds: TTL_SECONDS });

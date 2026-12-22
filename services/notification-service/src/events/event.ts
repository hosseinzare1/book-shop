import { z } from 'zod';

/** The six events this service understands (docs/api/asyncapi.yaml). */
export const EVENT_TYPES = [
  'user.registered',
  'order.confirmed',
  'order.payment_failed',
  'order.shipped',
  'order.delivered',
  'order.cancelled',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

const uuid = z.guid().transform((v) => v.toLowerCase());
// Exactly one address: no commas, spaces or angle brackets that a mail library could read as more.
const email = z.string().max(254).regex(/^[^\s@,;<>"]+@[^\s@,;<>"]+$/);
const phone = z.string().regex(/^\+989\d{9}$/).nullable();
const money = z.object({ amountMinor: z.int().min(0), currency: z.literal('IRR') });

const envelope = {
  id: uuid,
  source: z.string(),
  time: z.iso.datetime(),
  correlationId: z.string(),
};
const order = {
  orderId: uuid,
  userId: uuid,
  customer: z.object({ email, name: z.string(), phone }),
  items: z.array(z.object({ title: z.string(), quantity: z.int().min(1), unitPrice: money })).min(1),
  total: money,
};

const EventSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('user.registered'), data: z.object({ userId: uuid, email, fullName: z.string(), phone }) }),
  z.object({ ...envelope, type: z.literal('order.confirmed'), data: z.object(order) }),
  z.object({
    ...envelope,
    type: z.literal('order.payment_failed'),
    data: z.object({ ...order, reason: z.enum(['card_declined', 'insufficient_funds', 'payment_unavailable']) }),
  }),
  z.object({ ...envelope, type: z.literal('order.shipped'), data: z.object({ ...order, note: z.string().nullish() }) }),
  z.object({ ...envelope, type: z.literal('order.delivered'), data: z.object(order) }),
  z.object({
    ...envelope,
    type: z.literal('order.cancelled'),
    data: z.object({ ...order, reason: z.string().nullish(), cancelledBy: z.enum(['customer', 'admin']), refunded: z.boolean() }),
  }),
]);

export type ShopEvent = z.infer<typeof EventSchema>;
export type OrderEvent = Exclude<ShopEvent, { type: 'user.registered' }>;

/** Why a message is unreadable. Lists field paths only, never values (they can be personal data). */
export class UnreadableEvent extends Error {}

export function parseEvent(content: Buffer): ShopEvent {
  let json: unknown;
  try {
    json = JSON.parse(content.toString('utf8'));
  } catch {
    throw new UnreadableEvent('not valid JSON');
  }
  const parsed = EventSchema.safeParse(json);
  if (!parsed.success) {
    throw new UnreadableEvent(`invalid fields: ${parsed.error.issues.map((i) => i.path.join('.') || '(root)').join(', ')}`);
  }
  return parsed.data;
}

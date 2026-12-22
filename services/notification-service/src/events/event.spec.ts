import { makeEvent, toBuffer } from '../../test/helpers/events';
import { EVENT_TYPES, UnreadableEvent, parseEvent } from './event';

const reason = (value: unknown) => {
  try {
    parseEvent(Buffer.isBuffer(value) ? value : toBuffer(value));
  } catch (e) {
    expect(e).toBeInstanceOf(UnreadableEvent);
    return (e as Error).message;
  }
  return null;
};

describe('parseEvent', () => {
  it.each(EVENT_TYPES)('reads a valid %s event', (type) => {
    expect(parseEvent(toBuffer(makeEvent(type)))).toMatchObject({ type });
  });

  it('accepts a missing phone', () => {
    expect(reason(makeEvent('user.registered', { phone: null }))).toBeNull();
  });

  it('refuses broken JSON, unknown types and missing fields', () => {
    expect(reason(Buffer.from('{nope'))).toBe('not valid JSON');
    expect(reason({ ...makeEvent('order.confirmed'), type: 'order.lost' })).toContain('type');
    expect(reason(makeEvent('order.confirmed', { items: [] }))).toContain('data.items');
    expect(reason(makeEvent('order.confirmed', { total: { amountMinor: 1.5, currency: 'IRR' } }))).toContain('data.total.amountMinor');
  });

  it('refuses an address that could become several recipients, without repeating it', () => {
    const message = reason(makeEvent('user.registered', { email: 'a@x.com,b@y.com' }));
    expect(message).toContain('data.email');
    expect(message).not.toContain('x.com');
    expect(reason(makeEvent('user.registered', { email: 'a@x.com\r\nBcc: b@y.com' }))).toContain('data.email');
  });
});

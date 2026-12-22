import { Logger } from '@nestjs/common';
import { mongo } from 'mongoose';
import { makeEvent } from '../../test/helpers/events';
import { EmailChannel } from '../channels/email.channel';
import { SmsProvider, maskPhone } from '../channels/sms.provider';
import { MetricsService } from '../common/metrics/metrics.service';
import { AppConfig } from '../config/config';
import { TemplatesService } from '../templates/templates.service';
import { NotificationSender, redact } from './notification.sender';
import { NotificationStore } from './notification.store';

beforeAll(() => Logger.overrideLogger(false));

function setup() {
  const store = {
    claim: jest.fn().mockResolvedValue({ state: 'claimed', id: 'n1' }),
    markSent: jest.fn().mockResolvedValue(undefined),
    markNotSent: jest.fn().mockResolvedValue(undefined),
  };
  const email = { send: jest.fn().mockResolvedValue(undefined) };
  const sms = { send: jest.fn().mockResolvedValue(undefined) };
  const sender = new NotificationSender(
    store as unknown as NotificationStore,
    new TemplatesService({ shopUrl: 'https://shop.test' } as AppConfig),
    email as unknown as EmailChannel,
    sms as SmsProvider,
    new MetricsService(),
  );
  return { store, email, sms, sender };
}
const outage = () => new mongo.MongoNetworkError('connection lost');

describe('NotificationSender', () => {
  it('sends email and SMS for order.confirmed, but no SMS without a phone', async () => {
    const { sender, email, sms } = setup();
    expect(await sender.deliver(makeEvent('order.confirmed'), 1)).toEqual(['done', 'done']);
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(sms.send).toHaveBeenCalledWith('+989121234567', expect.stringContaining('ثبت شد'));

    const noPhone = makeEvent('order.confirmed', { customer: { email: 'a@b.co', name: 'S', phone: null } });
    expect(await sender.deliver(noPhone, 1)).toEqual(['done']);
  });

  it('does not repeat the email when only the SMS failed', async () => {
    const { sender, store, email, sms } = setup();
    sms.send.mockRejectedValueOnce(new Error('sms down'));
    const event = makeEvent('order.confirmed');
    expect(await sender.deliver(event, 1)).toEqual(['done', 'failed']);
    store.claim.mockImplementation(async (_e, draft) => (draft.channel === 'email' ? { state: 'SENT' } : { state: 'claimed', id: 'n2' }));
    expect(await sender.deliver(event, 2)).toEqual(['done', 'done']);
    expect(email.send).toHaveBeenCalledTimes(1);
    expect(sms.send).toHaveBeenCalledTimes(2);
  });

  it('marks RETRYING before the fifth attempt and FAILED on it', async () => {
    const { sender, store, email } = setup();
    email.send.mockRejectedValue(new Error('550 <sara@example.com> refused'));
    const event = makeEvent('user.registered');
    expect(await sender.deliver(event, 4)).toEqual(['failed']);
    expect(await sender.deliver(event, 5)).toEqual(['failed']);
    expect(store.markNotSent.mock.calls).toEqual([
      ['n1', 'RETRYING', '550 <[email]> refused'],
      ['n1', 'FAILED', '550 <[email]> refused'],
    ]);
  });

  it('sends nothing while another worker owns the notification', async () => {
    const { sender, store, email } = setup();
    store.claim.mockResolvedValue({ state: 'busy' });
    expect(await sender.deliver(makeEvent('user.registered'), 1)).toEqual(['postponed']);
    expect(email.send).not.toHaveBeenCalled();
  });

  it('a MongoDB outage does not use up an attempt, any other error does', async () => {
    const { sender, store } = setup();
    store.claim.mockRejectedValueOnce(outage());
    expect(await sender.deliver(makeEvent('user.registered'), 1)).toEqual(['postponed']);
    store.claim.mockRejectedValueOnce(new Error('validation'));
    expect(await sender.deliver(makeEvent('user.registered'), 1)).toEqual(['failed']);
  });

  it('retries saving SENT, because the email is already out', async () => {
    const { sender, store, email } = setup();
    store.markSent.mockRejectedValueOnce(outage());
    expect(await sender.deliver(makeEvent('user.registered'), 1)).toEqual(['done']);
    expect(store.markSent).toHaveBeenCalledTimes(2);
    expect(email.send).toHaveBeenCalledTimes(1);
  });
});

it('keeps personal data out of logs', () => {
  expect(maskPhone('+989121234567')).toBe('+98912***4567');
  expect(redact('no route to +989121234567 for sara@example.com')).toBe('no route to [phone] for [email]');
});

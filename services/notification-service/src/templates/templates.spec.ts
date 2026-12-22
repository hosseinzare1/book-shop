import { makeEvent, ORDER_ID } from '../../test/helpers/events';
import { AppConfig } from '../config/config';
import { EVENT_TYPES, EventType } from '../events/event';
import { formatDateTime, formatNumber, formatToman } from './format';
import { SUBJECTS, TEMPLATE_BY_EVENT, TemplatesService } from './templates.service';

const templates = new TemplatesService({ shopUrl: 'https://shop.test' } as AppConfig);
const LINK = `https://shop.test/orders/${ORDER_ID}`;

describe('Persian formats', () => {
  it('shows toman with Persian digits', () => {
    expect(formatToman(4500000)).toBe('۴۵۰٬۰۰۰ تومان');
    expect(formatNumber(12)).toBe('۱۲');
  });

  it('shows Jalali dates in Tehran time (UTC+03:30, so late evening is the next day)', () => {
    const text = formatDateTime('2026-12-08T21:05:12.456Z');
    expect(text).toContain('۱۸ آذر ۱۴۰۵');
    expect(text).toContain('۰۰:۳۵');
  });
});

describe('emails', () => {
  it.each(EVENT_TYPES)('%s: Persian, right-to-left, with a plain-text version', (type) => {
    const { subject, html, text } = templates.email(makeEvent(type));
    expect(subject).toBe(SUBJECTS[TEMPLATE_BY_EVENT[type]]);
    expect(html).toContain('<html lang="fa" dir="rtl">');
    expect(html).toContain(`<h1 style="margin:0 0 12px;font-size:21px;line-height:1.6;">${subject}</h1>`);
    for (const body of [html, text]) {
      expect(body).toContain('Sara Ahmadi');
      expect(body).toContain('۱۸ آذر ۱۴۰۵');
      expect(body).not.toMatch(/undefined|\[object|\{\{/);
    }
    expect(text).not.toMatch(/<\w/);
  });

  it.each(EVENT_TYPES.filter((t) => t !== 'user.registered'))('%s: lists the books and the total in toman', (type) => {
    const { html, text } = templates.email(makeEvent(type));
    for (const body of [html, text]) {
      expect(body).toContain('Dune');
      expect(body).toContain('۹۰۰٬۰۰۰ تومان');
      expect(body).toContain(ORDER_ID);
    }
  });

  it('escapes values from the event in HTML', () => {
    const attack = '<img src=x onerror=alert(1)>';
    const cases: [EventType, object][] = [
      ['user.registered', { fullName: attack }],
      ['order.confirmed', { items: [{ title: attack, quantity: 1, unitPrice: { amountMinor: 10, currency: 'IRR' } }] }],
      ['order.shipped', { note: attack }],
      ['order.cancelled', { reason: attack }],
    ];
    for (const [type, data] of cases) {
      const { html } = templates.email(makeEvent(type, data));
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;img');
    }
  });

  it('explains a failed payment and links to the order', () => {
    const { html, text } = templates.email(makeEvent('order.payment_failed'));
    expect(text).toContain('موجودی کارت کافی نبود.');
    expect(text).toContain(`پرداخت دوباره: ${LINK}`);
    expect(html).toContain(`href="${LINK}"`);
  });

  it('shows the shipping note only when there is one', () => {
    expect(templates.email(makeEvent('order.shipped')).text).toContain('کد رهگیری 12345');
    expect(templates.email(makeEvent('order.shipped', { note: null })).text).not.toContain('توضیح فروشگاه');
  });

  it('cancelled: says who and whether money came back, and hides internal codes', () => {
    const own = templates.email(makeEvent('order.cancelled')).text;
    expect(own).toContain('طبق درخواست خودتان');
    expect(own).toContain('برگردانده شد');
    expect(own).not.toContain('cancelled_by_customer');
    const shop = templates.email(makeEvent('order.cancelled', { cancelledBy: 'admin', refunded: false, reason: 'اتمام موجودی' })).text;
    expect(shop).toContain('از طرف فروشگاه');
    expect(shop).toContain('مبلغی از شما دریافت نشده است');
    expect(shop).toContain('اتمام موجودی');
  });
});

describe('SMS', () => {
  it('exists only for confirmed and shipped orders', () => {
    const withSms = EVENT_TYPES.filter((t) => templates.sms(makeEvent(t)) !== null);
    expect(withSms).toEqual(['order.confirmed', 'order.shipped']);
    expect(templates.sms(makeEvent('order.confirmed'))).toContain('۹۰۰٬۰۰۰ تومان');
    expect(templates.sms(makeEvent('order.confirmed'))).toContain(LINK);
  });
});

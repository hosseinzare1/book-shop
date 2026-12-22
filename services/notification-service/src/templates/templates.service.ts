import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import Handlebars, { TemplateDelegate } from 'handlebars';
import { APP_CONFIG, AppConfig } from '../config/config';
import { EventType, ShopEvent } from '../events/event';
import { TEMPLATES, TemplateName } from '../mongo/schemas';
import { formatDateTime, formatNumber, formatToman } from './format';

export const TEMPLATE_BY_EVENT: Record<EventType, TemplateName> = {
  'user.registered': 'welcome',
  'order.confirmed': 'order-confirmed',
  'order.payment_failed': 'order-payment-failed',
  'order.shipped': 'order-shipped',
  'order.delivered': 'order-delivered',
  'order.cancelled': 'order-cancelled',
};

export const SUBJECTS: Record<TemplateName, string> = {
  welcome: 'به بوک‌شاپ خوش آمدید',
  'order-confirmed': 'سفارش شما ثبت شد',
  'order-payment-failed': 'پرداخت سفارش شما انجام نشد',
  'order-shipped': 'سفارش شما ارسال شد',
  'order-delivered': 'سفارش شما تحویل داده شد',
  'order-cancelled': 'سفارش شما لغو شد',
};

const PAYMENT_FAILURES = {
  card_declined: 'بانک، پرداخت با این کارت را نپذیرفت.',
  insufficient_funds: 'موجودی کارت کافی نبود.',
  payment_unavailable: 'سرویس پرداخت در دسترس نبود.',
};

/** Reasons written by our own code (cancelled_by_customer, reservation_expired…), not by a person. */
const INTERNAL_REASON = /^[a-z]+(_[a-z]+)+$/;

const VIEWS = join(__dirname, 'views');
const view = (file: string) => readFileSync(join(VIEWS, file), 'utf8');

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/**
 * Persian emails and SMS, rendered with Handlebars. HTML views escape every value from the event.
 * Plain-text views do not (there is nothing to inject into), so they never render as HTML.
 */
@Injectable()
export class TemplatesService {
  private readonly html = new Map<TemplateName, TemplateDelegate>();
  private readonly text = new Map<TemplateName, TemplateDelegate>();

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    const hb = Handlebars.create();
    hb.registerPartial('layout', view('layout.html.hbs'));
    hb.registerPartial('items', view('items.html.hbs'));
    hb.registerPartial('button', view('button.html.hbs'));
    hb.registerPartial('order-text', view('order.txt.hbs'));
    for (const name of TEMPLATES) {
      // `strict`: a typo in a template fails the tests instead of printing nothing.
      this.html.set(name, hb.compile(view(`${name}.html.hbs`), { strict: true }));
      this.text.set(name, hb.compile(view(`${name}.txt.hbs`), { strict: true, noEscape: true }));
    }
  }

  email(event: ShopEvent): RenderedEmail {
    const name = TEMPLATE_BY_EVENT[event.type];
    const subject = SUBJECTS[name];
    const context = { subject, ...this.context(event) };
    return { subject, html: this.html.get(name)!(context), text: this.text.get(name)!(context).trim() + '\n' };
  }

  /** The SMS text, or null for events that send no SMS (docs/api/openapi/notification.yaml). */
  sms(event: ShopEvent): string | null {
    switch (event.type) {
      case 'order.confirmed':
        return `بوک‌شاپ\nسفارش شما به مبلغ ${formatToman(event.data.total.amountMinor)} ثبت شد.\nپیگیری: ${this.orderUrl(event.data.orderId)}`;
      case 'order.shipped':
        return `بوک‌شاپ\nسفارش شما ارسال شد.\nپیگیری: ${this.orderUrl(event.data.orderId)}`;
      default:
        return null;
    }
  }

  private context(event: ShopEvent): Record<string, unknown> {
    const common = { shopUrl: this.config.shopUrl, date: formatDateTime(event.time) };
    if (event.type === 'user.registered') return { ...common, name: event.data.fullName };

    const { orderId, customer, items, total } = event.data;
    return {
      ...common,
      name: customer.name,
      orderId,
      orderUrl: this.orderUrl(orderId),
      total: formatToman(total.amountMinor),
      items: items.map((i) => ({
        title: i.title,
        quantity: formatNumber(i.quantity),
        price: formatToman(i.unitPrice.amountMinor * i.quantity),
      })),
      failure: event.type === 'order.payment_failed' ? PAYMENT_FAILURES[event.data.reason] : null,
      note: event.type === 'order.shipped' ? event.data.note?.trim() || null : null,
      ...(event.type === 'order.cancelled' && {
        byCustomer: event.data.cancelledBy === 'customer',
        refunded: event.data.refunded,
        reason: event.data.reason && !INTERNAL_REASON.test(event.data.reason) ? event.data.reason : null,
      }),
    };
  }

  private orderUrl(orderId: string): string {
    return `${this.config.shopUrl}/orders/${orderId}`;
  }
}

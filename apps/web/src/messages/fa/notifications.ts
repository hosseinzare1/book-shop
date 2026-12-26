import type { NotificationChannel, NotificationEvent } from '@/lib/api/types';

/** Names of the messages the shop sends. The text of a message is written by Notification Service. */
export const notifications = {
  events: {
    'user.registered': 'خوش‌آمدگویی',
    'order.confirmed': 'ثبت سفارش',
    'order.payment_failed': 'پرداخت ناموفق',
    'order.shipped': 'ارسال سفارش',
    'order.delivered': 'تحویل سفارش',
    'order.cancelled': 'لغو سفارش',
  } satisfies Record<NotificationEvent, string>,
  channels: { email: 'ایمیل', sms: 'پیامک' } satisfies Record<NotificationChannel, string>,
};

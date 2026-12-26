import type { NotificationStatus, OrderStatus, PaymentStatus, SimulationMode, UserRole } from '@/lib/api/types';

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';
type StatusMap<T extends string> = Record<T, { label: string; tone: Tone }>;

/** Label and colour of every status shown with <StatusBadge>. */
export const statuses = {
  order: {
    PENDING: { label: 'در انتظار', tone: 'neutral' },
    STOCK_RESERVED: { label: 'موجودی رزرو شد', tone: 'info' },
    PAYMENT_FAILED: { label: 'پرداخت ناموفق', tone: 'danger' },
    CONFIRMED: { label: 'تأییدشده', tone: 'info' },
    SHIPPED: { label: 'ارسال‌شده', tone: 'warning' },
    DELIVERED: { label: 'تحویل‌شده', tone: 'success' },
    REJECTED: { label: 'ردشده', tone: 'danger' },
    CANCELLED: { label: 'لغوشده', tone: 'neutral' },
  } satisfies StatusMap<OrderStatus>,
  payment: {
    SUCCEEDED: { label: 'موفق', tone: 'success' },
    DECLINED: { label: 'پذیرفته نشد', tone: 'danger' },
    FAILED: { label: 'خطای پرداخت', tone: 'danger' },
    REFUNDED: { label: 'وجه برگشت داده شد', tone: 'neutral' },
  } satisfies StatusMap<PaymentStatus>,
  notification: {
    SENT: { label: 'فرستاده شد', tone: 'success' },
    RETRYING: { label: 'در حال ارسال', tone: 'warning' },
    FAILED: { label: 'ارسال نشد', tone: 'danger' },
  } satisfies StatusMap<NotificationStatus>,
  simulation: {
    normal: { label: 'عادی', tone: 'success' },
    always_fail: { label: 'همیشه ناموفق', tone: 'danger' },
    timeout: { label: 'بدون پاسخ', tone: 'danger' },
    flaky: { label: 'گاهی خراب', tone: 'warning' },
    down: { label: 'از کار افتاده', tone: 'danger' },
  } satisfies StatusMap<SimulationMode>,
  role: {
    admin: { label: 'مدیر', tone: 'info' },
    customer: { label: 'مشتری', tone: 'neutral' },
  } satisfies StatusMap<UserRole>,
};

/** Texts about an order that both the customer and the admin pages show. */
export const orders = {
  timeline: 'پیگیری وضعیت',
  progress: { confirmed: 'ثبت و پرداخت', shipped: 'تحویل به پست', delivered: 'رسیدن به دست شما' },
  reason: 'دلیل',
  /** Reasons written by the services. Any other reason was typed by a person and is shown as it is. */
  reasons: {
    card_declined: 'بانک، پرداخت با این کارت را نپذیرفت.',
    insufficient_funds: 'موجودی کارت کافی نبود.',
    payment_unavailable: 'سرویس پرداخت در دسترس نبود.',
    out_of_stock: 'موجودی کتاب کافی نبود.',
    book_unavailable: 'کتاب دیگر در فروشگاه نیست.',
    product_unavailable: 'سرویس کتاب‌ها در دسترس نبود.',
    reservation_expired: 'مهلت رزرو موجودی تمام شد.',
    cancelled_by_customer: 'لغو توسط مشتری',
    cancelled_by_admin: 'لغو توسط مدیر',
  } as Record<string, string>,
};

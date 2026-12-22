/**
 * Persian text for the API's stable error codes (docs/api/README.md).
 * The API's own English `title`, `detail` and `message` are never shown to users.
 */
export const problemMessages: Record<string, string> = {
  'malformed-request': 'درخواست قابل خواندن نبود. دوباره تلاش کنید.',
  'validation-error': 'بعضی از اطلاعات واردشده درست نیست.',
  unauthorized: 'لطفاً دوباره وارد شوید.',
  forbidden: 'اجازهٔ انجام این کار را ندارید.',
  'not-found': 'مورد درخواستی پیدا نشد.',
  'rate-limited': 'تعداد تلاش‌ها زیاد بود. کمی صبر کنید و دوباره تلاش کنید.',
  'internal-error': 'خطایی در سرور رخ داد. کمی بعد دوباره تلاش کنید.',
  'email-taken': 'حسابی با این ایمیل وجود دارد.',
  'invalid-credentials': 'ایمیل یا رمز عبور نادرست است.',
  'invalid-refresh-token': 'نشست شما به پایان رسیده است. دوباره وارد شوید.',
  'cannot-change-own-role': 'نمی‌توانید نقش خودتان را تغییر دهید.',
  'isbn-taken': 'کتابی با این شابک وجود دارد.',
  'unknown-category': 'این دسته‌بندی وجود ندارد.',
  'insufficient-stock': 'موجودی کافی نیست.',
  'out-of-stock': 'موجودی این کتاب کافی نیست.',
  'book-unavailable': 'یکی از کتاب‌ها دیگر موجود نیست.',
  'payment-declined': 'پرداخت پذیرفته نشد.',
  'invalid-card': 'شمارهٔ کارت معتبر نیست.',
  'payment-unavailable': 'سرویس پرداخت در دسترس نیست. کمی بعد دوباره تلاش کنید.',
  'product-unavailable': 'سرویس کتاب‌ها در دسترس نیست. کمی بعد دوباره تلاش کنید.',
  'invalid-status-transition': 'وضعیت فعلی سفارش اجازهٔ این کار را نمی‌دهد.',
  'idempotency-key-reuse': 'این درخواست قبلاً با اطلاعات دیگری ثبت شده است.',
  'request-in-progress': 'درخواست قبلی هنوز در حال انجام است.',
  'refund-unavailable': 'بازگشت وجه فعلاً ممکن نیست. سفارش تغییری نکرد.',
  'notification-not-resendable': 'فقط اعلان‌های ناموفق را می‌توان دوباره فرستاد.',
  // Created by the web app itself, not by a service.
  'service-unavailable': 'سرویس در دسترس نیست. کمی بعد دوباره تلاش کنید.',
  'network-error': 'ارتباط با سرور برقرار نشد. اینترنت خود را بررسی کنید.',
};

export const unknownErrorMessage = 'خطایی رخ داد. دوباره تلاش کنید.';

/** Text shown under a form field, by the field error's `code`. */
export const fieldErrorMessages: Record<string, string> = {
  required: 'این فیلد الزامی است.',
  invalid_type: 'نوع مقدار درست نیست.',
  invalid_format: 'قالب مقدار درست نیست.',
  invalid_value: 'این مقدار مجاز نیست.',
  too_short: 'مقدار خیلی کوتاه است.',
  too_long: 'مقدار خیلی بلند است.',
  too_small: 'عدد خیلی کوچک است.',
  too_large: 'عدد خیلی بزرگ است.',
  not_unique: 'مقدار تکراری است.',
  incorrect: 'مقدار نادرست است.',
};

export const unknownFieldErrorMessage = 'مقدار درست نیست.';

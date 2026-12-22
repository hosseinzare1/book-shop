/** Persian display formats (ADR-0011): only templates use them; events and the API stay in English. */
const TIME_ZONE = 'Asia/Tehran';

const number = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 1234 -> ۱٬۲۳۴ */
export function formatNumber(value: number): string {
  return number.format(value);
}

/** Whole rials -> "۴۵۰٬۰۰۰ تومان" (1 toman = 10 rials). */
export function formatToman(rials: number): string {
  return `${formatNumber(rials / 10)} تومان`;
}

/** UTC ISO time -> Jalali date and time in Tehran. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

import type { Money } from '@/lib/api/types';
import { common } from '@/messages/fa/common';

const LOCALE = 'fa-IR';
const TIME_ZONE = 'Asia/Tehran';

const number = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
const date = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});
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

/** Changes digits only, for codes such as phone numbers: "+98912" -> "+۹۸۹۱۲" */
export function toPersianDigits(text: string): string {
  return text.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)] ?? digit);
}

/** Persian and Arabic digits -> Latin digits, for text typed by the user. */
export function toLatinDigits(text: string): string {
  return text
    .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

/** Reads a number typed with any digits and separators. Returns null when it is not a number. */
export function parseNumber(text: string): number | null {
  const latin = toLatinDigits(text).replace(/[\s,٬،]/g, '').replace('٫', '.').replace('−', '-');
  return /^-?\d+(\.\d+)?$/.test(latin) ? Number(latin) : null;
}

/** API money (whole rials) -> "۴۵۰٬۰۰۰ تومان". Always show prices with this. */
export function formatMoney(money: Money): string {
  return `${formatNumber(rialsToToman(money.amountMinor))} ${common.currency}`;
}

export function rialsToToman(rials: number): number {
  return rials / 10;
}

/** A price typed in Toman -> the money object the API expects (whole rials). */
export function tomanToMoney(toman: number): Money {
  return { amountMinor: Math.round(toman * 10), currency: 'IRR' };
}

/** UTC ISO time -> Jalali date in Tehran, e.g. ۱ دی ۱۴۰۵ */
export function formatDate(iso: string): string {
  return date.format(new Date(iso));
}

/** UTC ISO time -> Jalali date and time in Tehran. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

const day = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: TIME_ZONE, month: 'long', day: 'numeric' });

/** A calendar day of the API ("2026-12-31", already a Tehran day) -> ۱۰ دی */
export function formatDay(isoDate: string): string {
  return day.format(new Date(`${isoDate}T12:00:00Z`));
}

import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatMoney, parseNumber, toPersianDigits, tomanToMoney } from '@/lib/format';

describe('money', () => {
  it('shows rials as Toman with Persian digits', () => {
    expect(formatMoney({ amountMinor: 4_500_000, currency: 'IRR' })).toBe('۴۵۰٬۰۰۰ تومان');
    expect(formatMoney({ amountMinor: 0, currency: 'IRR' })).toBe('۰ تومان');
  });

  it('keeps a last rial that is not a whole Toman', () => {
    expect(formatMoney({ amountMinor: 15, currency: 'IRR' })).toBe('۱٫۵ تومان');
  });

  it('converts typed Toman to whole rials', () => {
    expect(tomanToMoney(450_000)).toEqual({ amountMinor: 4_500_000, currency: 'IRR' });
    expect(tomanToMoney(1.1)).toEqual({ amountMinor: 11, currency: 'IRR' });
  });
});

describe('parseNumber', () => {
  it.each([
    ['450000', 450_000],
    ['۴۵۰٬۰۰۰', 450_000],
    ['٤٥٠,٠٠٠', 450_000],
    [' -۵ ', -5],
    ['۱٫۵', 1.5],
  ])('reads %s', (text, value) => expect(parseNumber(text)).toBe(value));

  it.each(['', 'abc', '12a', '1.2.3', '--1'])('rejects "%s"', (text) => expect(parseNumber(text)).toBeNull());
});

describe('dates', () => {
  it('uses the Jalali calendar in Tehran, where the day starts 3.5 hours before UTC', () => {
    expect(formatDate('2026-12-22T20:29:00.000Z')).toBe('۱ دی ۱۴۰۵');
    expect(formatDate('2026-12-22T20:31:00.000Z')).toBe('۲ دی ۱۴۰۵');
    expect(formatDateTime('2026-12-22T20:31:00.000Z')).toContain('۰۰:۰۱');
  });
});

it('changes only the digits of a code', () => {
  expect(toPersianDigits('+989121234567')).toBe('+۹۸۹۱۲۱۲۳۴۵۶۷');
});

import { z } from 'zod';
import type { CreateOrderInput } from '@/lib/api/types';
import { toLatinDigits } from '@/lib/format';
import { getFieldErrorMessage } from '@/lib/problem';
import { testCards } from './test-cards';

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(1, getFieldErrorMessage('required'))
    .min(min, getFieldErrorMessage('too_short'))
    .max(max, getFieldErrorMessage('too_long'));

/** Digits typed on any keyboard, without spaces and dashes. */
const digits = (value: string) => toLatinDigits(value).replace(/[\s-]/g, '');

const code = (normalize: (value: string) => string, pattern: RegExp) =>
  z
    .string()
    .trim()
    .min(1, getFieldErrorMessage('required'))
    .transform(normalize)
    .pipe(z.string().regex(pattern, getFieldErrorMessage('invalid_format')));

/** 0912…, 98912…, 0098912… and +98912… all become the format of the API: +98912… */
const toE164 = (value: string) => digits(value).replace(/^(?:\+98|0098|98|0)?(?=9\d{9}$)/, '+98');

/** Same limits as `AddressInput` in docs/api/openapi/order.yaml. */
export const checkoutSchema = z.object({
  recipientName: text(2, 100),
  phone: code(toE164, /^\+989\d{9}$/),
  province: text(2, 50),
  city: text(2, 50),
  line1: text(3, 200),
  line2: z.string().trim().max(200, getFieldErrorMessage('too_long')),
  postalCode: code(digits, /^\d{10}$/),
  cardNumber: z.enum(testCards.map((card) => card.number)),
});

export type CheckoutValues = z.output<typeof checkoutSchema>;

export function toOrderInput(
  { cardNumber, line2, ...address }: CheckoutValues,
  items: CreateOrderInput['items'],
): CreateOrderInput {
  return {
    items: items.map(({ bookId, quantity }) => ({ bookId, quantity })),
    shippingAddress: { ...address, ...(line2 && { line2 }) },
    payment: { method: 'card', cardNumber },
  };
}

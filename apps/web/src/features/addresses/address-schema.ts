import { z } from 'zod';
import type { Address, AddressInput } from '@/lib/api/types';
import { toLatinDigits } from '@/lib/format';
import { getFieldErrorMessage } from '@/lib/problem';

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

export const phoneSchema = code(toE164, /^\+989\d{9}$/);

/** Same limits as `AddressInput` in docs/api/openapi/order.yaml and user.yaml. */
export const addressSchema = z.object({
  recipientName: text(2, 100),
  phone: phoneSchema,
  province: text(2, 50),
  city: text(2, 50),
  line1: text(3, 200),
  line2: z.string().trim().max(200, getFieldErrorMessage('too_long')),
  postalCode: code(digits, /^\d{10}$/),
});

export type AddressFormValues = z.input<typeof addressSchema>;

export const addressFieldNames = ['recipientName', 'phone', 'province', 'city', 'line1', 'line2', 'postalCode'] as const;

export const emptyAddress: AddressFormValues = {
  recipientName: '',
  phone: '',
  province: '',
  city: '',
  line1: '',
  line2: '',
  postalCode: '',
};

/** A saved address as the values of the form. */
export function toAddressForm(address: Address | AddressInput): AddressFormValues {
  const { recipientName, phone, province, city, line1, line2, postalCode } = address;
  return { recipientName, phone, province, city, line1, line2: line2 ?? '', postalCode };
}

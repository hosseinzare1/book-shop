import { z } from 'zod';
import { addressSchema } from '@/features/addresses/address-schema';
import type { CreateOrderInput } from '@/lib/api/types';
import { testCards } from './test-cards';

export const checkoutSchema = addressSchema.extend({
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

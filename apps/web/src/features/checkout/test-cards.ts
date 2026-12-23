import { fa } from '@/messages/fa';

const t = fa.shop.checkout.cards;

/** The test cards of docs/api/README.md. The number decides the result of the payment. */
export const testCards = [
  { number: '4242424242424242', label: t.success },
  { number: '4000000000000002', label: t.declined },
  { number: '4000000000009995', label: t.insufficientFunds },
  { number: '4000000000000119', label: t.processingError },
  { number: '4000000000003220', label: t.timeout },
];

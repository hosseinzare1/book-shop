import type { OrderStatus } from '@/lib/api/types';

/** The colour block of an order in the customer's pages. */
export function statusColor(status: OrderStatus): string {
  switch (status) {
    case 'CONFIRMED':
      return 'bg-lilac';
    case 'SHIPPED':
      return 'bg-sun';
    case 'DELIVERED':
      return 'bg-mint';
    case 'PAYMENT_FAILED':
    case 'REJECTED':
      return 'bg-coral';
    default:
      return 'bg-secondary';
  }
}

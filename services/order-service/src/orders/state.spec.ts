import { guard, statuses } from './state';

it('guards every source and destination, including terminal states', () => {
  const edges = [
    'PENDING STOCK_RESERVED', 'PENDING REJECTED', 'STOCK_RESERVED CONFIRMED',
    'STOCK_RESERVED PAYMENT_FAILED', 'STOCK_RESERVED CANCELLED', 'PAYMENT_FAILED STOCK_RESERVED',
    'PAYMENT_FAILED REJECTED', 'PAYMENT_FAILED CANCELLED', 'CONFIRMED SHIPPED',
    'CONFIRMED CANCELLED', 'SHIPPED DELIVERED',
  ];
  for (const status of statuses) {
    for (const next of statuses) {
      const change = () => guard({ id: 'order', status }, next);
      if (edges.includes(status + ' ' + next)) expect(change).not.toThrow();
      else expect(change).toThrow('Invalid status transition');
    }
  }
});

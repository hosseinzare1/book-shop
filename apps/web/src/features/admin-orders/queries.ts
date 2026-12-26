import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { adminListOrders, type ListOrdersParams } from '@/lib/api/orders';

/** Every query of this section starts with this key, so one call can refresh them all. */
export const ordersKey = ['admin-orders'];

export function useAdminOrders(params: ListOrdersParams) {
  return useQuery({
    queryKey: [...ordersKey, params],
    queryFn: () => adminListOrders(params),
    placeholderData: keepPreviousData,
  });
}

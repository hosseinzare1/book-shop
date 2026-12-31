import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminGetOrderStats, adminListOrders, adminUpdateOrderStatus, cancelOrder, getOrder, type ListOrdersParams } from '@/lib/api/orders';

/** Every query of this section starts with this key, so one call can refresh them all. */
export const ordersKey = ['admin-orders'];

export function useAdminOrders(params: ListOrdersParams) {
  return useQuery({
    queryKey: [...ordersKey, params],
    queryFn: () => adminListOrders(params),
    placeholderData: keepPreviousData,
  });
}

export function useOrderStats(days = 14) {
  return useQuery({
    queryKey: [...ordersKey, 'stats', days],
    queryFn: () => adminGetOrderStats(days),
    placeholderData: keepPreviousData,
  });
}

export function useOrder(orderId: string) {
  return useQuery({
    queryKey: [...ordersKey, orderId],
    queryFn: () => getOrder(orderId),
  });
}

export function useUpdateOrderStatus(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: 'SHIPPED' | 'DELIVERED') => adminUpdateOrderStatus(orderId, status),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ordersKey }),
  });
}

export function useCancelOrder(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelOrder(orderId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ordersKey }),
  });
}

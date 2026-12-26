import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { payOrderAgain } from '@/features/checkout/attempt';
import { cancelOrder, getOrder, listMyOrders } from '@/lib/api/orders';
import type { OrderStatus } from '@/lib/api/types';

/** Every query of this section starts with this key, so one call can refresh them all. */
const myOrdersKey = ['my-orders'];

/** Order Service is still working on these. They change without a click of the customer. */
const IN_PROGRESS: (OrderStatus | undefined)[] = ['PENDING', 'STOCK_RESERVED'];

export function useMyOrders(params: { page: number; limit: number }) {
  return useQuery({
    queryKey: [...myOrdersKey, params],
    queryFn: () => listMyOrders(params),
    placeholderData: keepPreviousData,
  });
}

export function useMyOrder(orderId: string) {
  return useQuery({
    queryKey: [...myOrdersKey, orderId],
    queryFn: () => getOrder(orderId),
    refetchInterval: ({ state }) => (IN_PROGRESS.includes(state.data?.status) ? 5_000 : false),
  });
}

export function usePayOrder(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cardNumber: string) => payOrderAgain(orderId, { method: 'card', cardNumber }),
    // Also after an error: a failed payment changes the order too, e.g. to "rejected" when the stock is gone.
    onSettled: () => queryClient.invalidateQueries({ queryKey: myOrdersKey }),
  });
}

export function useCancelMyOrder(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelOrder(orderId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: myOrdersKey }),
  });
}

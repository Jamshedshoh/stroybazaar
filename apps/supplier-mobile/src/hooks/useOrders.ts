import type { SupplierApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supplier } from '@/api/client';
import { query } from '@/api/query';
import { useLiveInterval } from './useLiveInterval';

type Order = SupplierApi['Order'];

export const useOrders = (status?: SupplierApi['OrderStatus']) =>
  useQuery({ queryKey: ['orders', status ?? 'all'], queryFn: () => supplier.get<Order[]>(`/orders${query({ status })}`) });

/** One order, kept current while its screen is in front: the buyer answers the price, and a driver moves it. */
export function useOrder(orderId: string) {
  const refetchInterval = useLiveInterval();
  return useQuery({ queryKey: ['order', orderId], queryFn: () => supplier.get<Order>(`/orders/${encodeURIComponent(orderId)}`), refetchInterval });
}

/** Moves an order to the status the API offers next (`nextStatus`). */
export function useAdvanceOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (order: Order) =>
      supplier.patch<Order>(`/orders/${encodeURIComponent(order.id)}`, { status: order.nextStatus }),
    onSuccess: (order) => {
      client.setQueryData(['order', order.id], order);
      void client.invalidateQueries({ queryKey: ['orders'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

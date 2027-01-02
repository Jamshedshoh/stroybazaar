import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { delivery, tracker } from '@/api/client';
import { useLiveInterval } from './useLiveInterval';

const LIVE_MS = 20_000;

export const useMe = () => useQuery({ queryKey: ['me'], queryFn: delivery.me });

/** The orders, and each one still to deliver in full: addresses and phones stay readable without a connection. */
export function useOrders(enabled: boolean) {
  const client = useQueryClient();
  const refetchInterval = useLiveInterval(LIVE_MS);
  return useQuery({
    queryKey: ['orders'],
    queryFn: async () => {
      const orders = await delivery.orders();
      for (const { id, next } of orders) if (next) void client.prefetchQuery({ queryKey: ['order', id], queryFn: () => delivery.order(id) });
      return orders;
    },
    refetchInterval,
    enabled,
  });
}

export function useOrder(id: string) {
  const refetchInterval = useLiveInterval(LIVE_MS);
  return useQuery({ queryKey: ['order', id], queryFn: () => delivery.order(id), refetchInterval });
}

/** What buyers follow. Without an answer from tracker-api the orders work as ever. */
export function useTracking() {
  const refetchInterval = useLiveInterval(LIVE_MS);
  return useQuery({ queryKey: ['tracking'], queryFn: tracker.orders, refetchInterval, retry: false });
}

/** One step on an order. Everything is read again afterwards, also after a refusal: someone changed the order meanwhile. */
export function useStep() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    networkMode: 'always',
    onSettled: () => Promise.all([['order'], ['orders'], ['tracking']].map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

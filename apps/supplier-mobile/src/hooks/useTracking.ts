import type { SupplierApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tracking } from '@/api/client';
import { useLiveInterval } from './useLiveInterval';

/** What the buyer sees of a delivery that is under way. */
export function useTracking(order: SupplierApi['Order']) {
  const refetchInterval = useLiveInterval();
  const enabled = order.status === 'confirmed' || order.status === 'out_for_delivery';
  // The order's status is part of the key: when it moves, the delivery has moved too.
  return useQuery({ queryKey: ['tracking', order.id, order.status], queryFn: () => tracking.of(order.id), refetchInterval, enabled });
}

export function useTrackingStep(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    // Also after a refusal: the order may be over meanwhile.
    onSettled: () => Promise.all([['tracking', orderId], ['order', orderId]].map((queryKey) => client.invalidateQueries({ queryKey }))),
  });
}

export const useTrackingSettings = () => useQuery({ queryKey: ['tracking-settings'], queryFn: tracking.settings });
export function useSaveTrackingSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: tracking.saveSettings,
    onSuccess: async (settings) => {
      client.setQueryData(['tracking-settings'], settings);
      await client.invalidateQueries({ queryKey: ['tracking'] });
    },
  });
}

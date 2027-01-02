import type { DeliveryApi, SupplierApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { delivery } from '@/api/client';
import { useLiveInterval } from './useLiveInterval';

/** The driver from the load board of before, for an order that had one. */
export function useOldLoad(order: SupplierApi['Order']) {
  const refetchInterval = useLiveInterval();
  return useQuery({ queryKey: ['old-load', order.id], queryFn: () => delivery.oldLoad(order.id), refetchInterval, enabled: order.hasDelivery });
}

/** One step on an order's delivery. The order is read again: it holds the price, the driver and what can come next. */
export function useDeliveryStep(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    // Also after a refusal: someone changed the order meanwhile. The order is waited for, so a form doesn't come back with old values.
    onSettled: async () => {
      for (const queryKey of [['old-load', orderId], ['orders'], ['dashboard']]) void client.invalidateQueries({ queryKey });
      await client.invalidateQueries({ queryKey: ['order', orderId] });
    },
  });
}

/** How the supplier's orders can reach buyers. */
export const useDeliverySettings = () => useQuery({ queryKey: ['delivery-settings'], queryFn: delivery.settings });

export function useSaveDeliverySettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: DeliveryApi['DeliverySettingsInput']) => delivery.saveSettings(input),
    onSuccess: (settings) => client.setQueryData(['delivery-settings'], settings),
  });
}

export const useOwnDrivers = () => useQuery({ queryKey: ['own-drivers'], queryFn: delivery.ownDrivers });

/** Adds, changes or removes one of the supplier's drivers. */
export function useOwnDriverStep() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    onSettled: () => client.invalidateQueries({ queryKey: ['own-drivers'] }),
  });
}

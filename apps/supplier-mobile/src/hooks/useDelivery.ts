import type { DeliveryApi } from '@stroybazaar/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { delivery } from '@/api/client';
import { useLiveInterval } from './useLiveInterval';

/** An order's delivery by a StroyBazaar driver; kept current while the screen is in front. */
export function useDelivery(orderId: string) {
  const refetchInterval = useLiveInterval();
  return useQuery({ queryKey: ['delivery', orderId], queryFn: () => delivery.ofOrder(orderId), refetchInterval });
}

/** The drivers asking for a load that is on the board. */
export function useCandidates(loadId: string) {
  const refetchInterval = useLiveInterval();
  return useQuery({ queryKey: ['candidates', loadId], queryFn: () => delivery.candidates(loadId), refetchInterval });
}

/** One step on an order's delivery. The order is read again too: a driver's load decides its next step. */
export function useDeliveryStep(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (step: () => Promise<unknown>) => step(),
    // Also after a refusal: someone changed the delivery meanwhile.
    onSettled: () => {
      for (const queryKey of [['delivery', orderId], ['candidates'], ['order', orderId], ['orders']]) void client.invalidateQueries({ queryKey });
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

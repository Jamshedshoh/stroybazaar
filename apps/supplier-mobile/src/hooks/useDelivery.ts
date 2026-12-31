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
    mutationFn: (step: () => Promise<DeliveryApi['SupplierLoad']>) => step(),
    // Also after a refusal: someone changed the delivery meanwhile.
    onSettled: () => {
      for (const queryKey of [['delivery', orderId], ['candidates'], ['order', orderId], ['orders']]) void client.invalidateQueries({ queryKey });
    },
  });
}

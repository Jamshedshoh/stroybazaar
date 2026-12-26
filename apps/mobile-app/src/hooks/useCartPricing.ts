import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { priceCart } from '@/api/client';
import { useStore } from '@/store/useStore';

/**
 * The cart priced by the server, as checkout will charge it; asked again whenever the cart changes.
 * While new prices load, the last ones stay on screen (`isPlaceholderData`): don't order on those.
 */
export function useCartPricing() {
  const items = useStore((state) => state.items);
  const lines = items.map(({ productId, quantity }) => ({ productId, quantity }));
  const query = useQuery({
    queryKey: ['cartPrice', lines],
    queryFn: () => priceCart(lines),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
  });
  const pricing = lines.length > 0 ? query.data : undefined;
  return {
    pricing,
    /** True when `pricing` is for the cart as it is now. */
    current: Boolean(pricing) && !query.isPlaceholderData && !query.isFetching,
    line: (productId: string) => pricing?.suppliers.flatMap((group) => group.lines).find((l) => l.productId === productId),
    error: query.error,
    refetch: query.refetch,
  };
}

import type { SupplierApi } from '@stroybazaar/api-client';
import { useQuery } from '@tanstack/react-query';
import { supplier } from '@/api/client';
import { useSession } from '@/store/session';

/** The signed-in staff member, the supplier they work as, and all their suppliers. */
export function useMe() {
  const token = useSession((state) => state.token);
  const supplierId = useSession((state) => state.supplierId);
  return useQuery({
    queryKey: ['me', supplierId],
    queryFn: () => supplier.get<SupplierApi['Me']>('/me'),
    enabled: Boolean(token),
  });
}

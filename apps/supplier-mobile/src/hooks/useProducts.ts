import type { SupplierApi } from '@stroybazaar/api-client';
import { useQuery } from '@tanstack/react-query';
import { supplier } from '@/api/client';
import { query } from '@/api/query';

type Product = SupplierApi['Product'];

/** Your products; `active` filters visible (true) or hidden (false). */
export const useProducts = (active?: boolean) =>
  useQuery({ queryKey: ['products', active ?? 'all'], queryFn: () => supplier.get<Product[]>(`/products${query({ active })}`) });

export const useProduct = (productId: string | undefined) =>
  useQuery({
    queryKey: ['product', productId],
    queryFn: () => supplier.get<Product>(`/products/${encodeURIComponent(productId!)}`),
    enabled: Boolean(productId),
  });

export const useCategories = () =>
  useQuery({ queryKey: ['categories'], queryFn: () => supplier.get<SupplierApi['Category'][]>('/categories'), staleTime: 10 * 60_000 });

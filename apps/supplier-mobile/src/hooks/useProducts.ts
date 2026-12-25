import type { SupplierApi } from '@stroybazaar/api-client';
import { useQuery } from '@tanstack/react-query';
import { catalog, supplier } from '@/api/client';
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

/** Product types matching what the supplier typed; nothing under two letters. */
export const useTypeSearch = (search: string) =>
  useQuery({
    queryKey: ['catalog-types', search.trim().toLowerCase()],
    queryFn: () => catalog.searchTypes(search),
    enabled: search.trim().length >= 2,
    staleTime: 5 * 60_000,
  });

/** A product type with its labels; shared by the form and the product list. */
export const useProductType = (typeId: string | null | undefined) =>
  useQuery({ queryKey: ['catalog-type', typeId], queryFn: () => catalog.fetchType(typeId!), enabled: Boolean(typeId), staleTime: 10 * 60_000 });

export const useUnits = () => useQuery({ queryKey: ['units'], queryFn: catalog.fetchUnits, staleTime: 30 * 60_000 });

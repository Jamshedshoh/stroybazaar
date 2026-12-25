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

/** Subgroups matching what the supplier typed; nothing under two letters. */
export const useSubgroupSearch = (search: string) =>
  useQuery({
    queryKey: ['catalog-subgroups', search.trim().toLowerCase()],
    queryFn: () => catalog.searchSubgroups(search),
    enabled: search.trim().length >= 2,
    staleTime: 5 * 60_000,
  });

/** What is under a catalog node (the categories for null), while browsing is open. */
export const useCatalogBrowse = (parentId: string | null, enabled: boolean) =>
  useQuery({ queryKey: ['catalog-browse', parentId], queryFn: () => catalog.browse(parentId ?? undefined), enabled, staleTime: 10 * 60_000 });

/** A subgroup with its fields; shared by the form and the product list. */
export const useSubgroup = (subgroupId: string | null | undefined) =>
  useQuery({ queryKey: ['catalog-subgroup', subgroupId], queryFn: () => catalog.fetchSubgroup(subgroupId!), enabled: Boolean(subgroupId), staleTime: 10 * 60_000 });

export const useUnits = () => useQuery({ queryKey: ['units'], queryFn: catalog.fetchUnits, staleTime: 30 * 60_000 });

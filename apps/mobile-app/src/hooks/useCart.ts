import { useQuery } from '@tanstack/react-query';
import { fetchProducts, fetchSuppliers } from '@/api/client';
import { useStore } from '@/store/useStore';
import type { Product, Supplier } from '@/types';

export interface CartLine {
  product: Product;
  quantity: number;
  supplier?: Supplier;
  /** False when the supplier doesn't deliver to the buyer's city; such lines can't be ordered. */
  available: boolean;
}

/** The cart's items with their products and suppliers, checked against the buyer's city. */
export function useCartLines() {
  const items = useStore((state) => state.items);
  const city = useStore((state) => state.city);
  // Unfiltered, so items added before a city change still show (as unavailable).
  const products = useQuery({ queryKey: ['products', 'all'], queryFn: () => fetchProducts() });
  const suppliers = useQuery({ queryKey: ['suppliers', 'all'], queryFn: () => fetchSuppliers() });

  const lines: CartLine[] = items.flatMap((item) => {
    const product = products.data?.find((p) => p.id === item.productId);
    if (!product) return [];
    const supplier = suppliers.data?.find((s) => s.id === product.supplierId);
    return [{ product, quantity: item.quantity, supplier, available: Boolean(supplier?.cities.includes(city)) }];
  });

  return {
    city,
    lines,
    blocked: lines.some((line) => !line.available),
    isLoading: products.isLoading || suppliers.isLoading,
    error: products.error ?? suppliers.error,
    refetch: () => void Promise.all([products.refetch(), suppliers.refetch()]),
  };
}

import { useQuery } from '@tanstack/react-query';
import { fetchFacets, fetchHomeNodes, fetchNode, fetchRootNodes } from '@/api/client';
import { useStore } from '@/store/useStore';
import type { CatalogIcon, City, Product } from '@/types';

// The catalog tree changes rarely; product counts follow listings, so they refresh more often.
const TREE_STALE = 1000 * 60 * 5;

/** The departments in the buyer's city; with `everywhere`, in any city (for icons). */
export function useRootNodes(everywhere = false) {
  const city = useStore((state) => state.city);
  const scope: City | undefined = everywhere ? undefined : city;
  return useQuery({ queryKey: ['catalog-nodes', scope ?? 'all'], queryFn: () => fetchRootNodes(scope), staleTime: TREE_STALE });
}

/** The home screen's catalog cards in the buyer's city. */
export function useHomeNodes() {
  const city = useStore((state) => state.city);
  return useQuery({ queryKey: ['catalog-home', city], queryFn: () => fetchHomeNodes(city), staleTime: TREE_STALE });
}

/** A catalog node with its path and children, counted for the buyer's city. */
export function useNode(nodeId: string | null | undefined) {
  const city = useStore((state) => state.city);
  return useQuery({ queryKey: ['catalog-node', nodeId, city], queryFn: () => fetchNode(nodeId!, city), enabled: Boolean(nodeId), staleTime: TREE_STALE });
}

/** The filters for a node's products, with the chosen spec filters and price range applied to the counts. */
export function useFacets(nodeId: string | undefined, filters: string | undefined, price: { priceMin?: number; priceMax?: number } = {}) {
  const city = useStore((state) => state.city);
  const { priceMin, priceMax } = price;
  return useQuery({
    queryKey: ['catalog-facets', nodeId, filters ?? '', priceMin ?? null, priceMax ?? null, city],
    queryFn: () => fetchFacets({ nodeId, filters, priceMin, priceMax, city }),
    enabled: Boolean(nodeId),
  });
}

/** Node id -> icon, from node cards already loaded. */
export const iconMap = (...lists: { id: string; icon: CatalogIcon }[][]) => new Map(lists.flat().map((node) => [node.id, node.icon]));

/** A product's icon: that of the deepest node on its catalog path found in `icons`. */
export function iconOf(product: Pick<Product, 'productTypePath'>, icons: Map<string, CatalogIcon>): CatalogIcon {
  for (const node of [...product.productTypePath].reverse()) {
    const icon = icons.get(node.id);
    if (icon) return icon;
  }
  return null;
}

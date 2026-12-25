import { useQuery } from '@tanstack/react-query';
import { fetchCategories } from '@/api/client';

/** Categories from the API (cached; they rarely change). */
export function useCategories() {
  return useQuery({ queryKey: ['categories'], queryFn: fetchCategories, staleTime: 1000 * 60 * 30 });
}

// The API names category icons for the websites (lucide); these are the closest Ionicons.
const ICONS: Record<string, string> = {
  layers: 'layers-outline',
  grid: 'grid-outline',
  box: 'cube-outline',
  square: 'square-outline',
  droplet: 'water-outline',
  tool: 'build-outline',
  zap: 'flash-outline',
  trello: 'albums-outline',
  hammer: 'hammer-outline',
};

export const ionicon = (icon?: string) => (icon && ICONS[icon]) || 'cube-outline';

/** The Ionicons name for a product's category, once categories have loaded. */
export function useCategoryIcon() {
  const { data } = useCategories();
  return (categoryId: string | null) => ionicon(data?.find((c) => c.id === categoryId)?.icon);
}

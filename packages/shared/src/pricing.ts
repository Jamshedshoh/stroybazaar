export interface PriceTiers {
  price: number;
  wholesaleTiers: { minQty: number; pricePerUnit: number }[];
}

/** Display estimate matching the server's rule: the best wholesale tier the quantity unlocks. */
export function estimateUnitPrice(product: PriceTiers, quantity: number) {
  return product.wholesaleTiers.reduce(
    (best, tier) => (quantity >= tier.minQty && tier.pricePerUnit < best ? tier.pricePerUnit : best),
    product.price,
  );
}

/**
 * The total a supplier's quote form starts with: the estimate at their catalog prices, or nothing
 * when an item isn't in the catalog, since the estimate would leave it out unnoticed.
 */
export const startingTotal = (estimate: number, items: { custom: boolean }[]): number | null =>
  estimate > 0 && !items.some((item) => item.custom) ? Math.round(estimate) : null;

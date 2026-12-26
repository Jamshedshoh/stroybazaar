import { Prisma } from "@stroybazaar/db";
import type { ActiveDeal } from "@stroybazaar/server";

export interface Priced {
  price: Prisma.Decimal;
  wholesaleTiers: { minQty: number; pricePerUnit: Prisma.Decimal }[];
}

/** Unit price for a quantity: the best wholesale tier the quantity unlocks, else the retail price. */
export function unitPriceFor(product: Priced, quantity: number) {
  let best = product.price;
  for (const tier of product.wholesaleTiers) {
    if (quantity >= tier.minQty && tier.pricePerUnit.lessThan(best)) best = tier.pricePerUnit;
  }
  return best;
}

export const roundMoney = (value: Prisma.Decimal) => value.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** One unit's price after a deal: a percent off (rounded to dirams), or a sale price that never raises the base. */
export function dealUnitPrice(base: Prisma.Decimal, deal: Pick<ActiveDeal, "kind" | "percent" | "salePrice"> | undefined): Prisma.Decimal {
  if (!deal) return base;
  if (deal.kind === "percent") return deal.percent ? roundMoney(base.times(100 - deal.percent).div(100)) : base;
  return deal.salePrice && deal.salePrice.lessThan(base) ? deal.salePrice : base;
}

export type PricedLine = {
  productId: string;
  quantity: number;
  /** The retail price or the wholesale tier the quantity reaches. */
  regularUnitPrice: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  /** The campaign that lowered the price; null when no deal lowers it. */
  campaignId: string | null;
};

/**
 * Prices lines the way checkout charges them: the base for the quantity, then the product's deal.
 * `total` is what the buyer pays; `saved` is what the deals take off the regular total.
 */
export function priceLines(
  lines: { product: Priced & { id: string }; quantity: number }[],
  deals: Map<string, ActiveDeal>,
): { lines: PricedLine[]; total: Prisma.Decimal; saved: Prisma.Decimal } {
  const priced = lines.map(({ product, quantity }) => {
    const regularUnitPrice = unitPriceFor(product, quantity);
    const deal = deals.get(product.id);
    const unitPrice = dealUnitPrice(regularUnitPrice, deal);
    const campaignId = deal && unitPrice.lessThan(regularUnitPrice) ? deal.campaignId : null;
    return { productId: product.id, quantity, regularUnitPrice, unitPrice, campaignId };
  });
  const sum = (price: (line: PricedLine) => Prisma.Decimal) =>
    roundMoney(priced.reduce((acc, line) => acc.plus(price(line).times(line.quantity)), new Prisma.Decimal(0)));
  const total = sum((line) => line.unitPrice);
  return { lines: priced, total, saved: sum((line) => line.regularUnitPrice).minus(total) };
}

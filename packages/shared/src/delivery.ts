// Delivery rules that both the APIs and the screens use.

const MINUTE = 60_000;

/** A pickup this long after the promised arrival still counts as on time. */
export const LATE_AFTER_MINUTES = 30;
export const isLate = (arriveAt: Date, pickedUpAt: Date) => pickedUpAt.getTime() - arriveAt.getTime() > LATE_AFTER_MINUTES * MINUTE;

// The delivery price -------------------------------------------------------------------------------

export type PriceRange = { min: number; max: number };

/** What delivery usually costs, from the prices by vehicle; null when a city has none. */
export const priceRange = (prices: number[]): PriceRange | null => (prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null);

/** Whether a supplier should look twice at the price they typed. The range is only a guide. */
export const outsideRange = (price: number, range: PriceRange | null) => range !== null && (price < range.min || price > range.max);

/** A typed delivery price, with a comma or a point; null when it isn't one the API takes. */
export function parsePrice(typed: string): number | null {
  const clean = typed.replace(/\s/g, "").replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) && Number(clean) <= 100_000 ? Number(clean) : null;
}

/** What to do with a typed delivery price. One outside the usual range is asked about once: `asked` is the price already asked about. */
export function priceStep(typed: string, range: PriceRange | null, asked: number | null): { amount: number; next: "send" | "ask" | "confirm" } | { amount: null; next: null } {
  const amount = parsePrice(typed);
  if (amount === null) return { amount, next: null };
  if (!outsideRange(amount, range)) return { amount, next: "send" };
  return { amount, next: asked === amount ? "confirm" : "ask" };
}

/** Whether an order waits for its supplier: for its next step, or for a delivery price. */
export const needsSupplier = (order: { nextStatus: string | null; delivery: { state: string } | null }) =>
  order.nextStatus !== null || order.delivery?.state === "needs_price" || order.delivery?.state === "declined";

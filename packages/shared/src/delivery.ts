// The delivery load board's rules that both the API and the screens use.

const MINUTE = 60_000;

/** A pickup this long after the promised arrival still counts as on time. */
export const LATE_AFTER_MINUTES = 30;
/** Arrivals at two loads of one driver must be at least this far apart. */
export const ARRIVAL_GAP_HOURS = 2;
/** An open load leaves the board this long after its ready time. */
export const LOAD_EXPIRES_HOURS = 24;
/** A load nobody was chosen for reminds the supplier after this long. */
export const CHOOSE_REMINDER_MINUTES = 60;
/** How long after delivery the driver can be rated. */
export const RATING_DAYS = 30;

export const CANDIDATE_SORTS = ["soonest", "rating", "deliveries"] as const;
export type CandidateSort = (typeof CANDIDATE_SORTS)[number];

export const isLate = (arriveAt: Date, pickedUpAt: Date) => pickedUpAt.getTime() - arriveAt.getTime() > LATE_AFTER_MINUTES * MINUTE;

/** Whether two arrivals are too close for one driver. */
export const arrivalsClash = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) < ARRIVAL_GAP_HOURS * 60 * MINUTE;

/** Whether a driver's vehicle can take a load: a size at least as big, and room for its weight. */
export function loadFit(load: { sizeMaxKg: number; weightKg: number }, driver: { sizeMaxKg: number; capacityKg: number }): "ok" | "too_small" {
  return driver.sizeMaxKg >= load.sizeMaxKg && driver.capacityKg >= load.weightKg ? "ok" : "too_small";
}

/** What the supplier compares drivers by. `rating` is null for a driver nobody has rated. */
export type SortableCandidate = { arriveAt: string; rating: number | null; delivered: number };

/** A sorted copy; equal drivers are settled by rating, then by arrival. */
export function sortCandidates<T extends SortableCandidate>(list: T[], by: CandidateSort): T[] {
  const soonest = (a: T, b: T) => Date.parse(a.arriveAt) - Date.parse(b.arriveAt);
  const rating = (a: T, b: T) => (b.rating ?? 0) - (a.rating ?? 0);
  const first = { soonest, rating, deliveries: (a: T, b: T) => b.delivered - a.delivered }[by];
  return [...list].sort((a, b) => first(a, b) || rating(a, b) || soonest(a, b));
}

/** Whether a supplier can say delivery isn't covered as things are: buyers have another way in every city. Otherwise the screens ask for it first. */
export function notCoveredReady(s: { pickup: boolean; buyerDriver: boolean; driversOn: boolean; cities: string[]; pickups: { city: string }[] }): boolean {
  return (s.pickup || (s.buyerDriver && s.driversOn)) && s.cities.every((city) => s.pickups.some((place) => place.city === city));
}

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

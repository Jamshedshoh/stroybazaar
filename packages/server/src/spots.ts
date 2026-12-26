// Sponsored spots: places on the buyer website that suppliers book for days, weeks or months.
// No payment during launch: a booking records its price only.
import type { BookingUnit, Prisma, SpotPlacement } from "@stroybazaar/db";

export const SPOT_PLACEMENTS = ["homeCarousel", "homeDeals", "categoryBanner", "categoryPinned"] as const satisfies readonly SpotPlacement[];
/** Placements that belong to one category (and show on its groups' and subgroups' pages too). */
export const CATEGORY_PLACEMENTS: readonly SpotPlacement[] = ["categoryBanner", "categoryPinned"];
/** Whether a booking of the placement shows a campaign (true) or a product (false). */
export const SHOWS_CAMPAIGN: Record<SpotPlacement, boolean> = { homeCarousel: true, homeDeals: false, categoryBanner: true, categoryPinned: false };
export const DEFAULT_PLACES: Record<SpotPlacement, number> = { homeCarousel: 4, homeDeals: 2, categoryBanner: 2, categoryPinned: 2 };
export const UNIT_DAYS: Record<BookingUnit, number> = { day: 1, week: 7, month: 30 };
/** The longest booking, in days. */
export const MAX_BOOKING_DAYS = 90;
/** How far ahead a booking may start: from tomorrow up to this many days (3 months). */
export const MAX_START_AHEAD_DAYS = 90;

type LocalizedText = { en: string; ru: string; tj: string };
type SpotRow = { id: string; placement: SpotPlacement; categoryId: string | null; places: number; priceDay: Prisma.Decimal; priceWeek: Prisma.Decimal; priceMonth: Prisma.Decimal; active: boolean };

export function spotPayload(spot: SpotRow, categoryName: LocalizedText | null) {
  return {
    id: spot.id,
    placement: spot.placement,
    category: spot.categoryId ? { id: spot.categoryId, name: categoryName ?? { en: spot.categoryId, ru: spot.categoryId, tj: spot.categoryId } } : null,
    places: spot.places,
    priceDay: spot.priceDay.toNumber(),
    priceWeek: spot.priceWeek.toNumber(),
    priceMonth: spot.priceMonth.toNumber(),
    active: spot.active,
  };
}

// Sponsored spots: places on the buyer website that suppliers book for days, weeks or months.
// A booking records its price; it is charged only while admins have paying for ads on (payments.ts).
import { prisma, type BookingStatus, type BookingUnit, type City, type Prisma, type SpotPlacement } from "@stroybazaar/db";
import { addDays } from "@stroybazaar/shared";
import { dateOf, dayOf } from "./campaigns";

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

/** The last day of a booking that starts on `startsOn` and lasts `count` units. */
export function bookingEndsOn(startsOn: string, unit: BookingUnit, count: number): string {
  return addDays(startsOn, UNIT_DAYS[unit] * count - 1);
}

/** What a booking costs at the spot's prices: the unit price × count × cities. */
export function bookingPrice(
  spot: { priceDay: Prisma.Decimal; priceWeek: Prisma.Decimal; priceMonth: Prisma.Decimal },
  unit: BookingUnit,
  count: number,
  cityCount: number,
): Prisma.Decimal {
  const unitPrice = unit === "day" ? spot.priceDay : unit === "week" ? spot.priceWeek : spot.priceMonth;
  return unitPrice.mul(count).mul(cityCount);
}

/**
 * Serializes bookings of one spot until the transaction ends, so two suppliers can't both take its last place.
 * The two-key form keeps it apart from the one-key campaign lock.
 */
export async function lockSpot(tx: Prisma.TransactionClient, spotId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(2, hashtext(${spotId}))`;
}

/** Places taken in a spot per city and day, keyed `${city}:${day}`, for `from`..`to` (both included). */
export async function placesTaken(
  spotId: string,
  cities: City[],
  from: string,
  to: string,
  db: Prisma.TransactionClient = prisma,
): Promise<Map<string, number>> {
  const rows = await db.spotPlace.groupBy({
    by: ["city", "day"],
    where: { spotId, city: { in: cities }, day: { gte: dateOf(from), lte: dateOf(to) } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [`${r.city}:${dayOf(r.day)}`, r._count._all]));
}

export type BookingState = "waiting" | "unpaid" | "scheduled" | "running" | "ended" | "cancelled";
export const BOOKING_STATES = ["waiting", "unpaid", "scheduled", "running", "ended", "cancelled"] as const satisfies readonly BookingState[];

export function bookingState(b: { status: BookingStatus; payBy: Date | null; startsOn: Date; endsOn: Date }, today: string): BookingState {
  if (b.status === "cancelled" || b.status === "unpaid") return b.status;
  // Out of time, even when its places aren't freed yet.
  if (b.status === "waiting") return b.payBy && b.payBy < new Date() ? "unpaid" : "waiting";
  if (dayOf(b.endsOn) < today) return "ended";
  return dayOf(b.startsOn) > today ? "scheduled" : "running";
}

/** Whether the supplier has a booking that isn't cancelled or over: it can still see and cancel those with `spots` off. */
export async function hasOpenBookings(supplierId: string, today: string, db: Prisma.TransactionClient = prisma): Promise<boolean> {
  return (await db.booking.count({ where: { supplierId, status: { in: ["booked", "waiting"] }, endsOn: { gte: dateOf(today) } } })) > 0;
}

/** The moment a Tajikistan day starts. */
export function tajikDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+05:00`);
}

/** Spot payloads with their categories' names. */
export async function describeSpots(spots: SpotRow[]) {
  const ids = [...new Set(spots.map((s) => s.categoryId).filter((id): id is string => !!id))];
  const nodes = ids.length ? await prisma.catalogNode.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(nodes.map((n) => [n.id, n.name as LocalizedText]));
  return spots.map((s) => spotPayload(s, s.categoryId ? (names.get(s.categoryId) ?? null) : null));
}

export const bookingInclude = {
  spot: true,
  cities: { select: { city: true }, orderBy: { city: "asc" } },
  campaign: { select: { id: true, title: true, products: { select: { productId: true } } } },
  product: { select: { id: true, name: true } },
  payments: { where: { status: "paid" } },
} satisfies Prisma.BookingInclude;
export type BookingWithDetails = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

/** The campaign or product a booking shows; null once it's deleted. */
export function bookingShows(b: BookingWithDetails) {
  if (b.campaign) return { kind: "campaign" as const, id: b.campaign.id, title: b.campaign.title as LocalizedText };
  if (b.product) return { kind: "product" as const, id: b.product.id, name: b.product.name as LocalizedText };
  return null;
}

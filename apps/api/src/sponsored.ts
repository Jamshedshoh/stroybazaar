// Which sponsored bookings buyers see. A booking shows only while every rule holds; one that can't show
// stays booked and is simply left out.
import { prisma, type City, type SpotPlacement } from "@stroybazaar/db";
import { activeDeals, dateOf, dealKey, hasFeature, listedProductWhere, loadFeatureFlags, SHOWS_CAMPAIGN } from "@stroybazaar/server";

export type ShowingBooking = { id: string; campaignId: string | null; productId: string | null };

/**
 * Bookings of `placement` (for category placements, of `categoryId`'s spot) that show today to a buyer in
 * `city`, oldest booking first: the booking covers today and the city, the spot is on, the supplier still
 * serves the city, isn't suspended and has `spots`, and what it shows can be seen — a running campaign with a
 * product listed there (banners: in the category), or a listed product (deals row: with a deal today).
 */
export async function showingBookings(placement: SpotPlacement, city: City, today: string, categoryId?: string): Promise<ShowingBooking[]> {
  const day = dateOf(today);
  const rows = await prisma.booking.findMany({
    where: {
      status: "booked",
      startsOn: { lte: day },
      endsOn: { gte: day },
      cities: { some: { city } },
      spot: { placement, active: true, ...(categoryId !== undefined && { categoryId }) },
      supplier: { status: { not: "suspended" }, cities: { has: city } },
    },
    include: {
      supplier: { select: { id: true, status: true } },
      campaign: { select: { status: true, kind: true, startsOn: true, endsOn: true, products: { select: { productId: true } } } },
    },
    orderBy: { createdAt: "asc" },
  });
  if (!rows.length) return [];

  const flags = await loadFeatureFlags();
  const candidates = rows.flatMap((b) => (b.productId ? [b.productId] : (b.campaign?.products.map((p) => p.productId) ?? [])));
  const listed = new Set(
    (
      await prisma.product.findMany({
        where: { id: { in: [...new Set(candidates)] }, ...listedProductWhere(city), ...(categoryId && { subgroup: { ancestorIds: { has: categoryId } } }) },
        select: { id: true },
      })
    ).map((p) => p.id),
  );
  const deals = placement === "homeDeals" ? await activeDeals([...listed], today) : null;

  return rows
    .filter((b) => {
      if (!hasFeature(flags, b.supplier, "spots")) return false;
      if (SHOWS_CAMPAIGN[placement]) {
        const c = b.campaign;
        return (
          !!c &&
          c.status === "approved" &&
          c.startsOn <= day &&
          c.endsOn >= day &&
          hasFeature(flags, b.supplier, dealKey(c.kind)) &&
          c.products.some((p) => listed.has(p.productId))
        );
      }
      return !!b.productId && listed.has(b.productId) && (!deals || deals.has(b.productId));
    })
    .map((b) => ({ id: b.id, campaignId: b.campaignId, productId: b.productId }));
}

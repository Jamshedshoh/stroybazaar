import { prisma, type City } from "@stroybazaar/db";
import { activeDeals, dateOf, dayOf, listedProductWhere, notFound, tajikToday, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { forDisplay, productInclude, serializeProduct } from "../serializers";
import { showingBookings, type ShowingBooking } from "../sponsored";

const DEALS_ROW = 8;
type LocalizedText = { en: string; ru: string; tj: string };

async function sponsoredCampaigns(bookings: ShowingBooking[]) {
  const ids = bookings.map((b) => b.campaignId).filter((id): id is string => !!id);
  const campaigns = await prisma.campaign.findMany({ where: { id: { in: ids } }, include: { supplier: { select: { id: true, name: true } } } });
  const byId = new Map(campaigns.map((c) => [c.id, c]));
  return bookings.flatMap((b) => {
    const c = b.campaignId ? byId.get(b.campaignId) : undefined;
    if (!c) return [];
    return [{ bookingId: b.id, campaign: { id: c.id, title: c.title as LocalizedText, kind: c.kind, percent: c.percent, endsOn: dayOf(c.endsOn), supplier: c.supplier } }];
  });
}

/** "Deals this week": booked products first, then other products with a deal today, soonest-ending first. */
async function dealsRow(city: City, today: string) {
  const booked = await showingBookings("homeDeals", city, today);
  const row: { bookingId: string | null; productId: string }[] = [];
  for (const b of booked) if (b.productId && !row.some((r) => r.productId === b.productId)) row.push({ bookingId: b.id, productId: b.productId });
  const day = dateOf(today);
  const running = await prisma.campaignProduct.findMany({
    where: { campaign: { status: "approved", startsOn: { lte: day }, endsOn: { gte: day } }, product: listedProductWhere(city) },
    select: { productId: true },
    orderBy: [{ campaign: { endsOn: "asc" } }, { campaign: { createdAt: "asc" } }],
    take: 100,
  });
  const deals = await activeDeals(running.map((r) => r.productId), today);
  for (const { productId } of running) {
    if (row.length >= DEALS_ROW) break;
    if (deals.has(productId) && !row.some((r) => r.productId === productId)) row.push({ bookingId: null, productId });
  }
  const products = await prisma.product.findMany({ where: { id: { in: row.map((r) => r.productId) } }, include: productInclude });
  const shown = new Map((await forDisplay(products)).map((p) => [p.id, serializeProduct(p)]));
  return row.slice(0, DEALS_ROW).flatMap((r) => {
    const product = shown.get(r.productId);
    return product ? [{ bookingId: r.bookingId, product }] : [];
  });
}

/** Adds one view or click to each booking's count for today, when the booking is booked and in its dates. */
async function count(bookingIds: string[], what: "views" | "clicks") {
  const today = tajikToday();
  const day = dateOf(today);
  const live = await prisma.booking.findMany({
    where: { id: { in: [...new Set(bookingIds)] }, status: "booked", startsOn: { lte: day }, endsOn: { gte: day } },
    select: { id: true },
  });
  const views = what === "views" ? 1 : 0;
  const clicks = what === "clicks" ? 1 : 0;
  for (const { id } of live) {
    await prisma.$executeRaw`
      INSERT INTO "BookingStat" ("bookingId", "day", "views", "clicks") VALUES (${id}, ${today}::date, ${views}, ${clicks})
      ON CONFLICT ("bookingId", "day") DO UPDATE SET "views" = "BookingStat"."views" + EXCLUDED."views", "clicks" = "BookingStat"."clicks" + EXCLUDED."clicks"`;
  }
}

export function registerSponsoredRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/sponsored/home",
    tags: ["Sponsored"],
    summary: "The home page's sponsored carousel slides and \"Deals this week\"",
    access: "public",
    query: S.SponsoredQuery,
    headers: S.LanguageHeader,
    response: { status: 200, description: "OK.", schema: S.SponsoredHome },
    errors: [422],
    handler: async ({ query }) => {
      const today = tajikToday();
      const [carousel, deals] = await Promise.all([showingBookings("homeCarousel", query.city, today).then(sponsoredCampaigns), dealsRow(query.city, today)]);
      return { carousel, deals };
    },
  });

  api.route({
    method: "get",
    path: "/sponsored/catalog/{nodeId}",
    tags: ["Sponsored"],
    summary: "A catalog page's sponsored banners and first-place products",
    description: "From its category's spots: a category's spots show on its groups' and subgroups' pages too.",
    access: "public",
    params: S.SponsoredNodeParams,
    query: S.SponsoredQuery,
    response: { status: 200, description: "OK.", schema: S.SponsoredCatalog },
    errors: [404, 422],
    handler: async ({ params, query }) => {
      const node = await prisma.catalogNode.findUnique({ where: { id: params.nodeId }, select: { id: true, ancestorIds: true } });
      if (!node) throw notFound("Catalog node");
      const categoryId = node.ancestorIds[0] ?? node.id;
      const today = tajikToday();
      const [banners, pinned] = await Promise.all([
        showingBookings("categoryBanner", query.city, today, categoryId).then(sponsoredCampaigns),
        showingBookings("categoryPinned", query.city, today, categoryId),
      ]);
      const seen = new Set<string>();
      return {
        banners,
        pinned: pinned.flatMap((b) => (b.productId && !seen.has(b.productId) && seen.add(b.productId) ? [{ bookingId: b.id, productId: b.productId }] : [])),
      };
    },
  });

  api.route({
    method: "post",
    path: "/sponsored/views",
    tags: ["Sponsored"],
    summary: "Report the sponsored bookings a page showed",
    description: "Adds a view to each for today; unknown bookings and ones not running are ignored.",
    access: "public",
    body: S.SponsoredViewsRequest,
    response: { status: 204, description: "Counted." },
    errors: [422],
    handler: async ({ body }) => {
      await count(body.bookingIds, "views");
    },
  });

  api.route({
    method: "post",
    path: "/sponsored/{bookingId}/click",
    tags: ["Sponsored"],
    summary: "Report a click on a sponsored booking",
    access: "public",
    params: S.SponsoredBookingParams,
    response: { status: 204, description: "Counted." },
    handler: async ({ params }) => {
      await count([params.bookingId], "clicks");
    },
  });
}

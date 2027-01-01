import { prisma, type City, type Prisma, type Spot } from "@stroybazaar/db";
import {
  addDays,
  assertFeature,
  bookingEndsOn,
  bookingInclude,
  bookingPrice,
  bookingShows,
  bookingState,
  conflict,
  dateOf,
  dayOf,
  daysInclusive,
  describeSpots,
  loadPaymentSettings,
  lockPayments,
  lockSpot,
  MAX_BOOKING_DAYS,
  MAX_START_AHEAD_DAYS,
  notFound,
  PAY_MINUTES,
  placesTaken,
  refundBooking,
  releaseUnpaid,
  SHOWS_CAMPAIGN,
  tajikDayStart,
  tajikToday,
  UNIT_DAYS,
  unprocessable,
  type ApiRouter,
  type AuthUser,
  type BookingWithDetails,
  type SupplierHeaders,
} from "@stroybazaar/server";
import * as S from "../schemas";
import { SupplierHeader, supplierOf } from "../supplier";

type LocalizedText = { en: string; ru: string; tj: string };

/**
 * What a booking of `spot` from `startsOn` to `endsOn` may show for the supplier: a campaign of
 * theirs whose dates cover the booking (banners: with a product in the category), or a listed product of
 * theirs (deals row: in such a campaign; first places: in the category). `only` narrows it to one choice.
 */
async function choicesFor(spot: Spot, supplierId: string, startsOn: string, endsOn: string, only: { campaignId?: string; productId?: string } = {}) {
  const covering: Prisma.CampaignWhereInput = { supplierId, status: "active", startsOn: { lte: dateOf(startsOn) }, endsOn: { gte: dateOf(endsOn) } };
  const inCategory: Prisma.ProductWhereInput = spot.categoryId ? { subgroup: { ancestorIds: { has: spot.categoryId } } } : {};
  if (SHOWS_CAMPAIGN[spot.placement]) {
    const campaigns = await prisma.campaign.findMany({
      where: { ...covering, ...(only.campaignId && { id: only.campaignId }), ...(spot.categoryId && { products: { some: { product: inCategory } } }) },
      orderBy: [{ startsOn: "asc" }, { createdAt: "asc" }],
      take: 100,
    });
    return {
      campaigns: campaigns.map((c) => ({ id: c.id, title: c.title as LocalizedText, kind: c.kind, percent: c.percent, startsOn: dayOf(c.startsOn), endsOn: dayOf(c.endsOn) })),
      products: [],
    };
  }
  const products = await prisma.product.findMany({
    where: {
      supplierId,
      active: true,
      ...inCategory,
      ...(only.productId && { id: only.productId }),
      ...(spot.placement === "homeDeals" && { campaigns: { some: { campaign: covering } } }),
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, name: true },
  });
  return { campaigns: [], products: products.map((p) => ({ id: p.id, name: p.name as LocalizedText })) };
}

/** Orders of the booking's products, in its cities, from its first day to its last (or today, or when it was cancelled). */
async function ordersWhileRan(b: BookingWithDetails, today: string): Promise<number> {
  const productIds = b.productId ? [b.productId] : (b.campaign?.products.map((p) => p.productId) ?? []);
  const first = dayOf(b.startsOn);
  if (!productIds.length || first > today) return 0;
  const last = dayOf(b.endsOn) < today ? dayOf(b.endsOn) : today;
  let until = tajikDayStart(addDays(last, 1));
  if (b.cancelledAt && b.cancelledAt < until) until = b.cancelledAt;
  return prisma.order.count({
    where: {
      supplierId: b.supplierId,
      status: { not: "cancelled" },
      city: { in: b.cities.map((c) => c.city) },
      createdAt: { gte: tajikDayStart(first), lt: until },
      lines: { some: { productId: { in: productIds } } },
    },
  });
}

async function describeBookings(rows: BookingWithDetails[]) {
  const today = tajikToday();
  const spots = await describeSpots(rows.map((b) => b.spot));
  const stats = rows.length
    ? await prisma.bookingStat.groupBy({ by: ["bookingId"], where: { bookingId: { in: rows.map((b) => b.id) } }, _sum: { views: true, clicks: true } })
    : [];
  const sums = new Map(stats.map((s) => [s.bookingId, s._sum]));
  return Promise.all(
    rows.map(async (b, i) => ({
      id: b.id,
      spot: spots[i]!,
      cities: b.cities.map((c) => c.city),
      unit: b.unit,
      count: b.count,
      startsOn: dayOf(b.startsOn),
      endsOn: dayOf(b.endsOn),
      price: b.price.toNumber(),
      state: bookingState(b, today),
      payBy: b.payBy?.toISOString() ?? null,
      paid: b.payments.length > 0,
      cancelReason: b.cancelReason,
      shows: bookingShows(b),
      results: { views: sums.get(b.id)?.views ?? 0, clicks: sums.get(b.id)?.clicks ?? 0, orders: await ordersWhileRan(b, today) },
      createdAt: b.createdAt.toISOString(),
    })),
  );
}

async function ownBooking(user: AuthUser, headers: SupplierHeaders, bookingId: string) {
  const supplier = await supplierOf(user, headers);
  const booking = await prisma.booking.findFirst({ where: { id: bookingId, supplierId: supplier.id }, include: bookingInclude });
  if (!booking) throw notFound("Booking");
  return { supplier, booking };
}

async function activeSpot(spotId: string) {
  const spot = await prisma.spot.findUnique({ where: { id: spotId } });
  if (!spot?.active) throw notFound("Spot");
  return spot;
}

export function registerSpotRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/spots",
    tags: ["Spots"],
    summary: "Sponsored spots you can book",
    description: "Active spots with their prices per city, and how busy the next 30 days are in the fullest of your cities.",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: S.SupplierSpot.array() },
    errors: [403],
    handler: async ({ user, headers }) => {
      const supplier = await supplierOf(user, headers);
      const spots = await prisma.spot.findMany({ where: { active: true }, orderBy: [{ placement: "asc" }, { categoryId: "asc" }, { createdAt: "asc" }] });
      const from = addDays(tajikToday(), 1);
      const to = addDays(from, 29);
      const rows = spots.length
        ? await prisma.spotPlace.groupBy({
            by: ["spotId", "city", "day"],
            where: { spotId: { in: spots.map((s) => s.id) }, city: { in: supplier.cities }, day: { gte: dateOf(from), lte: dateOf(to) } },
            _count: { _all: true },
          })
        : [];
      const fullest = new Map<string, number>(); // `${spotId}:${day}` → places taken in the fullest city
      for (const r of rows) {
        const key = `${r.spotId}:${dayOf(r.day)}`;
        fullest.set(key, Math.max(fullest.get(key) ?? 0, r._count._all));
      }
      const payloads = await describeSpots(spots);
      return spots.map((spot, i) => {
        const next30 = { full: 0, partly: 0 };
        for (const [key, taken] of fullest) {
          if (!key.startsWith(`${spot.id}:`)) continue;
          if (taken >= spot.places) next30.full += 1;
          else next30.partly += 1;
        }
        return { ...payloads[i]!, next30 };
      });
    },
  });

  api.route({
    method: "get",
    path: "/spots/{spotId}/availability",
    tags: ["Spots"],
    summary: "A spot's places taken, day by day",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.SpotParams,
    query: S.SpotAvailabilityQuery,
    response: { status: 200, description: "One entry per day.", schema: S.SpotDay.array() },
    errors: [403, 404, 422],
    handler: async ({ user, headers, params, query }) => {
      const supplier = await supplierOf(user, headers);
      const spot = await activeSpot(params.spotId);
      const length = daysInclusive(query.from, query.to);
      if (length < 1 || length > 92) throw unprocessable("BAD_RANGE", "Ask for 1 to 92 days.");
      const cities = [...new Set(query.cities)] as City[];
      const taken = await placesTaken(spot.id, cities, query.from, query.to);
      const mine = await prisma.spotPlace.findMany({
        where: { spotId: spot.id, supplierId: supplier.id, city: { in: cities }, day: { gte: dateOf(query.from), lte: dateOf(query.to) } },
        select: { day: true },
      });
      const mineDays = new Set(mine.map((m) => dayOf(m.day)));
      return Array.from({ length }, (_, i) => {
        const day = addDays(query.from, i);
        return { day, taken: Math.max(0, ...cities.map((c) => taken.get(`${c}:${day}`) ?? 0)), places: spot.places, mine: mineDays.has(day) };
      });
    },
  });

  api.route({
    method: "get",
    path: "/spots/{spotId}/choices",
    tags: ["Spots"],
    summary: "What a booking of the spot on those days may show",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.SpotParams,
    query: S.SpotChoicesQuery,
    response: { status: 200, description: "OK.", schema: S.SpotChoices },
    errors: [403, 404],
    handler: async ({ user, headers, params, query }) => {
      const supplier = await supplierOf(user, headers);
      return choicesFor(await activeSpot(params.spotId), supplier.id, query.startsOn, query.endsOn);
    },
  });

  api.route({
    method: "post",
    path: "/bookings",
    tags: ["Spots"],
    summary: "Book a spot",
    description:
      "While ads are paid for (payment-api's `adsOn`) the booking is `waiting` and holds its places until `payBy`: pay for it with payment-api's `POST /supplier/payments`. Otherwise it is free and confirmed at once, and `price` only records what it would cost. Every day needs a free place in every city (409 `SPOT_FULL`), and you hold at most one place of a spot per city and day (409 `ALREADY_BOOKED`).",
    access: "authenticated",
    headers: SupplierHeader,
    body: S.CreateBookingRequest,
    response: { status: 201, description: "Booked.", schema: S.SupplierBooking },
    errors: [403, 404, 409, 422],
    handler: async ({ user, headers, body }) => {
      const supplier = await supplierOf(user, headers);
      await assertFeature(supplier, "spots");
      const spot = await activeSpot(body.spotId);
      const notServed = body.cities.filter((c) => !supplier.cities.includes(c));
      if (notServed.length) throw unprocessable("BAD_CITY", "Book only cities you deliver to.", { cities: notServed });
      const today = tajikToday();
      const lastStart = addDays(today, MAX_START_AHEAD_DAYS);
      if (body.startsOn <= today || body.startsOn > lastStart) {
        throw unprocessable("BAD_START", "A booking starts from tomorrow up to 3 months ahead.", { from: addDays(today, 1), to: lastStart });
      }
      const days = UNIT_DAYS[body.unit] * body.count;
      if (days > MAX_BOOKING_DAYS) throw unprocessable("TOO_LONG", `A booking lasts at most ${MAX_BOOKING_DAYS} days.`, { maxDays: MAX_BOOKING_DAYS });
      const endsOn = bookingEndsOn(body.startsOn, body.unit, body.count);

      const wantsCampaign = SHOWS_CAMPAIGN[spot.placement];
      const chosen = wantsCampaign ? body.campaignId : body.productId;
      const other = wantsCampaign ? body.productId : body.campaignId;
      const choices = chosen && !other ? await choicesFor(spot, supplier.id, body.startsOn, endsOn, wantsCampaign ? { campaignId: chosen } : { productId: chosen }) : null;
      if (!choices || (wantsCampaign ? choices.campaigns : choices.products).length === 0) {
        throw unprocessable(
          "BAD_CHOICE",
          wantsCampaign
            ? "Pick a campaign of yours whose dates cover the booking (for a category banner, with a product in that category)."
            : spot.placement === "homeDeals"
              ? "Pick a product of yours in a campaign whose dates cover the booking."
              : "Pick a listed product of yours in this category.",
        );
      }

      const booking = await prisma.$transaction(
        async (tx) => {
          await lockSpot(tx, spot.id);
          const current = await tx.spot.findUnique({ where: { id: spot.id } });
          if (!current?.active) throw notFound("Spot");
          await releaseUnpaid(tx, spot.id);
          const range = { gte: dateOf(body.startsOn), lte: dateOf(endsOn) };
          const held = await tx.spotPlace.findMany({
            where: { spotId: spot.id, supplierId: supplier.id, city: { in: body.cities }, day: range },
            select: { day: true },
            distinct: ["day"],
            orderBy: { day: "asc" },
          });
          if (held.length) throw conflict("ALREADY_BOOKED", "You already hold a place in this spot on some of these days.", { days: held.map((h) => dayOf(h.day)) });
          const taken = await placesTaken(spot.id, body.cities, body.startsOn, endsOn, tx);
          const full = [...taken]
            .filter(([, n]) => n >= current.places)
            .map(([key]) => {
              const [city, day] = key.split(":");
              return { city: city!, day: day! };
            })
            .sort((a, b) => a.day.localeCompare(b.day) || a.city.localeCompare(b.city))
            .slice(0, 10);
          if (full.length) throw conflict("SPOT_FULL", "This spot has no free place on some of these days.", { full });
          const dayList = Array.from({ length: days }, (_, i) => dateOf(addDays(body.startsOn, i)));
          const price = bookingPrice(current, body.unit, body.count, body.cities.length);
          const toPay = (await loadPaymentSettings(tx)).adsOn && price.gt(0);
          return tx.booking.create({
            data: {
              status: toPay ? "waiting" : "booked",
              payBy: toPay ? new Date(Date.now() + PAY_MINUTES * 60_000) : null,
              spotId: spot.id,
              supplierId: supplier.id,
              campaignId: wantsCampaign ? chosen : null,
              productId: wantsCampaign ? null : chosen,
              startsOn: dateOf(body.startsOn),
              endsOn: dateOf(endsOn),
              unit: body.unit,
              count: body.count,
              price,
              createdById: user.id,
              cities: { create: body.cities.map((city) => ({ city })) },
              places: { createMany: { data: body.cities.flatMap((city) => dayList.map((day) => ({ spotId: spot.id, city, day, supplierId: supplier.id }))) } },
            },
            include: bookingInclude,
          });
        },
        { timeout: 15_000 },
      );
      console.info(
        `[supplier] booking ${booking.id} ${spot.placement}${spot.categoryId ? `:${spot.categoryId}` : ""} ${body.startsOn}..${endsOn} cities=${body.cities.join(",")} supplier=${supplier.id} by=${user.id}`,
      );
      return (await describeBookings([booking]))[0]!;
    },
  });

  api.route({
    method: "get",
    path: "/bookings",
    tags: ["Spots"],
    summary: "Your spot bookings, with their results",
    description: "Newest first. Listed without the `spots` feature too.",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK.", schema: S.SupplierBooking.array() },
    errors: [403],
    handler: async ({ user, headers }) => {
      const supplier = await supplierOf(user, headers);
      const rows = await prisma.booking.findMany({ where: { supplierId: supplier.id }, include: bookingInclude, orderBy: { createdAt: "desc" }, take: 200 });
      return describeBookings(rows);
    },
  });

  api.route({
    method: "get",
    path: "/bookings/{bookingId}",
    tags: ["Spots"],
    summary: "One of your bookings",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.BookingParams,
    response: { status: 200, description: "OK.", schema: S.SupplierBooking },
    errors: [403, 404],
    handler: async ({ user, headers, params }) => {
      const { booking } = await ownBooking(user, headers, params.bookingId);
      return (await describeBookings([booking]))[0]!;
    },
  });

  api.route({
    method: "post",
    path: "/bookings/{bookingId}/cancel",
    tags: ["Spots"],
    summary: "Cancel a booking before it starts",
    description: "Frees its places, and sends the money back if it was paid. Works without the `spots` feature too; a booking that has started can't be cancelled (409 `WRONG_STATE`).",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.BookingParams,
    response: { status: 200, description: "Cancelled.", schema: S.SupplierBooking },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { supplier, booking } = await ownBooking(user, headers, params.bookingId);
      const today = tajikToday();
      const saved = await prisma.$transaction(async (tx) => {
        await lockPayments(tx, supplier.id);
        const { count } = await tx.booking.updateMany({
          where: { id: booking.id, status: { in: ["booked", "waiting"] }, startsOn: { gt: dateOf(today) } },
          data: { status: "cancelled", cancelledAt: new Date(), cancelledById: user.id },
        });
        if (!count) throw conflict("WRONG_STATE", "Only a booking that hasn't started can be cancelled.", { state: bookingState(booking, today) });
        await tx.spotPlace.deleteMany({ where: { bookingId: booking.id } });
        await refundBooking(tx, booking, user.id, today);
        return tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include: bookingInclude });
      });
      console.info(`[supplier] booking ${booking.id} cancelled supplier=${supplier.id} by=${user.id}`);
      return (await describeBookings([saved]))[0]!;
    },
  });
}

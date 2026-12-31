import { prisma } from "@stroybazaar/db";
import {
  addDays,
  bookingInclude,
  bookingRefund,
  bookingShows,
  bookingState,
  CATEGORY_PLACEMENTS,
  conflict,
  dateOf,
  dayOf,
  describeSpots,
  lockPayments,
  notFound,
  refundBooking,
  SPOT_PLACEMENTS,
  tajikToday,
  unprocessable,
  type ApiRouter,
  type BookingWithDetails,
} from "@stroybazaar/server";
import * as S from "../schemas";

const adminBookingInclude = { ...bookingInclude, supplier: { select: { id: true, name: true } } };

function adminBooking(b: BookingWithDetails & { supplier: { id: string; name: string } }, today: string) {
  return {
    id: b.id,
    spotId: b.spotId,
    supplier: b.supplier,
    cities: b.cities.map((c) => c.city),
    unit: b.unit,
    count: b.count,
    startsOn: dayOf(b.startsOn),
    endsOn: dayOf(b.endsOn),
    price: b.price.toNumber(),
    state: bookingState(b, today),
    refundIfCancelled: b.payments[0] ? bookingRefund(b, b.payments[0], today).toNumber() : 0,
    cancelReason: b.cancelReason,
    shows: bookingShows(b),
    createdAt: b.createdAt.toISOString(),
  };
}

export function registerSpotRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/spots",
    tags: ["Spots"],
    summary: "Every sponsored spot",
    access: ["admin"],
    response: { status: 200, description: "OK, home spots first, then by category.", schema: S.Spot.array() },
    handler: async () => {
      const spots = await prisma.spot.findMany({ orderBy: [{ placement: "asc" }, { categoryId: "asc" }, { createdAt: "asc" }] });
      return describeSpots(spots);
    },
  });

  api.route({
    method: "post",
    path: "/spots",
    tags: ["Spots"],
    summary: "Set up a sponsored spot",
    description: "One spot per home placement, and one per category placement and category.",
    access: ["admin"],
    body: S.CreateSpotRequest,
    response: { status: 201, description: "Created.", schema: S.Spot },
    errors: [409, 422],
    handler: async ({ user, body }) => {
      const forCategory = CATEGORY_PLACEMENTS.includes(body.placement);
      if (forCategory) {
        const category = body.categoryId ? await prisma.catalogNode.findUnique({ where: { id: body.categoryId }, select: { level: true } }) : null;
        if (category?.level !== "category") throw unprocessable("BAD_CATEGORY", "Pick a category for this placement.");
      } else if (body.categoryId) {
        throw unprocessable("BAD_CATEGORY", "Home placements don't belong to a category.");
      }
      const categoryId = forCategory ? body.categoryId! : null;
      const existing = await prisma.spot.findFirst({ where: { placement: body.placement, categoryId } });
      if (existing) throw conflict("SPOT_EXISTS", "This spot is already set up: edit it instead.", { spotId: existing.id });
      const spot = await prisma.spot.create({
        data: {
          placement: body.placement,
          categoryId,
          places: body.places,
          priceDay: body.priceDay,
          priceWeek: body.priceWeek,
          priceMonth: body.priceMonth,
          active: body.active ?? true,
        },
      });
      console.info(`[admin] spot ${spot.id} ${spot.placement}${categoryId ? `:${categoryId}` : ""} created by=${user.id}`);
      return (await describeSpots([spot]))[0]!;
    },
  });

  api.route({
    method: "patch",
    path: "/spots/{spotId}",
    tags: ["Spots"],
    summary: "Change a spot's places, prices or on/off",
    access: ["admin"],
    params: S.SpotParams,
    body: S.UpdateSpotRequest,
    response: { status: 200, description: "Saved.", schema: S.Spot },
    errors: [404, 422],
    handler: async ({ user, params, body }) => {
      if (!(await prisma.spot.findUnique({ where: { id: params.spotId }, select: { id: true } }))) throw notFound("Spot");
      const spot = await prisma.spot.update({ where: { id: params.spotId }, data: body });
      console.info(`[admin] spot ${spot.id} updated ${Object.keys(body).join(",")} by=${user.id}`);
      return (await describeSpots([spot]))[0]!;
    },
  });

  api.route({
    method: "get",
    path: "/spots/timeline",
    tags: ["Spots"],
    summary: "Places taken in every spot, day by day, in one city",
    access: ["admin"],
    query: S.TimelineQuery,
    response: { status: 200, description: "OK.", schema: S.Timeline },
    errors: [422],
    handler: async ({ query }) => {
      const city = query.city ?? "dushanbe";
      const from = query.from ?? tajikToday();
      const days = Array.from({ length: query.days }, (_, i) => addDays(from, i));
      const spots = await describeSpots(await prisma.spot.findMany({ orderBy: { createdAt: "asc" } }));
      spots.sort(
        (a, b) => SPOT_PLACEMENTS.indexOf(a.placement) - SPOT_PLACEMENTS.indexOf(b.placement) || (a.category?.name.en ?? "").localeCompare(b.category?.name.en ?? ""),
      );
      const counts = await prisma.spotPlace.groupBy({
        by: ["spotId", "day"],
        where: { city, day: { gte: dateOf(from), lte: dateOf(days.at(-1)!) } },
        _count: { _all: true },
      });
      const taken = new Map(counts.map((c) => [`${c.spotId}:${dayOf(c.day)}`, c._count._all]));
      return { city, days, rows: spots.map((spot) => ({ spot, taken: days.map((day) => taken.get(`${spot.id}:${day}`) ?? 0) })) };
    },
  });

  api.route({
    method: "get",
    path: "/spots/{spotId}/bookings",
    tags: ["Spots"],
    summary: "The bookings holding places in a spot on one day in one city",
    access: ["admin"],
    params: S.SpotParams,
    query: S.BookingCellQuery,
    response: { status: 200, description: "Oldest first.", schema: S.AdminBooking.array() },
    errors: [404, 422],
    handler: async ({ params, query }) => {
      if (!(await prisma.spot.findUnique({ where: { id: params.spotId }, select: { id: true } }))) throw notFound("Spot");
      const places = await prisma.spotPlace.findMany({ where: { spotId: params.spotId, city: query.city, day: dateOf(query.day) }, select: { bookingId: true } });
      const bookings = await prisma.booking.findMany({
        where: { id: { in: places.map((p) => p.bookingId) } },
        include: adminBookingInclude,
        orderBy: { createdAt: "asc" },
      });
      const today = tajikToday();
      return bookings.map((b) => adminBooking(b, today));
    },
  });

  api.route({
    method: "post",
    path: "/bookings/{bookingId}/cancel",
    tags: ["Spots"],
    summary: "Cancel a booking that isn't over, with a reason the supplier sees",
    description: "Frees its places from today on; days already shown stay on the timeline. A paid booking's `refundIfCancelled` goes back to the supplier: all of it before the start, by hand for the days after today once it runs.",
    access: ["admin"],
    params: S.BookingParams,
    body: S.CancelBookingRequest,
    response: { status: 200, description: "Cancelled.", schema: S.AdminBooking },
    errors: [404, 409, 422],
    handler: async ({ user, params, body }) => {
      const booking = await prisma.booking.findUnique({ where: { id: params.bookingId } });
      if (!booking) throw notFound("Booking");
      const today = tajikToday();
      const saved = await prisma.$transaction(async (tx) => {
        await lockPayments(tx, booking.supplierId);
        const { count } = await tx.booking.updateMany({
          where: { id: booking.id, status: { in: ["booked", "waiting"] }, endsOn: { gte: dateOf(today) } },
          data: { status: "cancelled", cancelReason: body.reason, cancelledById: user.id, cancelledAt: new Date() },
        });
        if (!count) throw conflict("WRONG_STATE", "Only a booking that isn't over can be cancelled.", { state: bookingState(booking, today) });
        await tx.spotPlace.deleteMany({ where: { bookingId: booking.id, day: { gte: dateOf(today) } } });
        await refundBooking(tx, booking, user.id, today);
        return tx.booking.findUniqueOrThrow({ where: { id: booking.id }, include: adminBookingInclude });
      });
      console.info(`[admin] booking ${booking.id} cancelled by=${user.id}`);
      return adminBooking(saved, today);
    },
  });
}

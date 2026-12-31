import { prisma } from "@stroybazaar/db";
import { assertFeature, conflict, notFound, offeredWays, unprocessable, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { sortCandidates } from "@stroybazaar/shared";
import { cancelLoad, chooseDriver, isStale, postLoad, rateDriver, reopenLoad } from "../loads";
import type { Notify } from "../notices";
import * as S from "../schemas";
import { buyerLoadInclude, candidatesFor, needsReminder, serializeArrangedLoad, serializeBuyerDelivery, serializeHandover, sizeRef, supplierLoadInclude } from "../serializers";
import { changeOrder } from "./supplier-ways";

async function boughtOrder(user: AuthUser, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, buyerId: user.id }, include: { supplier: true, handover: true } });
  if (!order) throw notFound("Order");
  return order;
}

/** The delivery of an order the person bought; null when no StroyBazaar driver is (or was) involved. */
async function deliveryOf(user: AuthUser, orderId: string) {
  await boughtOrder(user, orderId);
  return prisma.load.findFirst({
    where: { orderId, status: { notIn: ["cancelled", "expired"] } },
    include: buyerLoadInclude,
    orderBy: { createdAt: "desc" },
  });
}

/** A load the person posted; the supplier's loads aren't theirs to manage. */
async function postedLoad(user: AuthUser, loadId: string) {
  const load = await prisma.load.findFirst({ where: { id: loadId, arrangedBy: "buyer", order: { buyerId: user.id } }, select: { id: true, orderId: true } });
  if (!load) throw notFound("Load");
  return load;
}

async function arrangementOf(user: AuthUser, orderId: string) {
  const { handover, city } = await boughtOrder(user, orderId);
  const [prices, load] = await Promise.all([
    prisma.deliveryPrice.findMany({ where: { city, size: { active: true } }, include: { size: true }, orderBy: [{ size: { position: "asc" } }, { size: { maxKg: "asc" } }] }),
    prisma.load.findFirst({ where: { orderId, arrangedBy: "buyer" }, include: supplierLoadInclude, orderBy: { createdAt: "desc" } }),
  ]);
  const asking = load?.status === "open" && !isStale(load);
  return {
    handover: handover && serializeHandover(handover),
    offers: prices.map(({ size, amount }) => ({ size: sizeRef(size), price: Number(amount), fits: !handover || size.maxKg >= handover.weightKg })),
    load: load && serializeArrangedLoad(load),
    candidates: asking ? sortCandidates((await candidatesFor([load], { order: { buyerId: user.id } }))(load), "soonest") : [],
    remindToChoose: load !== null && needsReminder(load),
  };
}

export function registerBuyerRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Buyer"], access: "authenticated" as const, params: S.OrderParams };
  const view = async (user: AuthUser, orderId: string) => {
    const load = await deliveryOf(user, orderId);
    return { delivery: load && serializeBuyerDelivery(load) };
  };

  api.route({
    ...common,
    method: "get",
    path: "/buyer/orders/{orderId}/delivery",
    summary: "Who brings your order, and where it is",
    response: { status: 200, description: "OK.", schema: S.BuyerDelivery },
    errors: [404],
    handler: ({ user, params }) => view(user, params.orderId),
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/rating",
    summary: "Rate the driver after delivery",
    body: S.RatingInput,
    response: { status: 201, description: "Rated.", schema: S.BuyerDelivery },
    errors: [404, 409],
    handler: async ({ user, params, body }) => {
      const load = await deliveryOf(user, params.orderId);
      if (!load) throw conflict("NOT_RATEABLE", "No StroyBazaar driver brought this order.");
      await rateDriver(load, "buyer", body);
      return view(user, params.orderId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/way",
    summary: "Change how your order gets to you",
    description:
      "Until the supplier accepts: any way they offer. After that: between choosing a driver and picking it up, until a driver is chosen (409 `WAY_LOCKED`, `DRIVER_HAS_LOAD`). 422 `WAY_NOT_OFFERED`, `ADDRESS_REQUIRED`.",
    body: S.ChangeWayInput,
    response: { status: 204, description: "Changed. A search for a driver ends." },
    errors: [404, 409],
    handler: async ({ user, params, body }) => {
      const own = await boughtOrder(user, params.orderId);
      const offered = (await offeredWays([own.supplierId], own.city)).get(own.supplierId);
      await changeOrder(own.id, user.id, true, async (tx, order) => {
        const free = order.status === "placed" || (order.status === "confirmed" && order.way !== "supplier" && body.way !== "supplier");
        if (!free) throw conflict("WAY_LOCKED", "This can't be changed any more. Call the supplier.");
        if (!offered?.ways.includes(body.way)) throw unprocessable("WAY_NOT_OFFERED", "This supplier doesn't offer this way of delivery in your city.");
        const place = body.way === "pickup" ? offered.pickup : null;
        // The address stays while it isn't needed, for a change back.
        const deliveryAddress = body.deliveryAddress || order.deliveryAddress;
        if (!place && !deliveryAddress) throw unprocessable("ADDRESS_REQUIRED", "Enter the delivery address.");
        await tx.order.update({
          where: { id: order.id },
          data: { way: body.way, deliveryAddress, pickupAddress: place?.address ?? null, pickupNote: place?.note ?? null, ...(order.way !== body.way && { pickupReadyAt: null }) },
        });
      });
    },
  });

  // Choosing the driver --------------------------------------------------------------------------

  api.route({
    ...common,
    method: "get",
    path: "/buyer/orders/{orderId}/arrangement",
    summary: "Choosing a driver for your order: vehicles, drivers asking, and the one you chose",
    response: { status: 200, description: "OK.", schema: S.Arrangement },
    errors: [404],
    handler: ({ user, params }) => arrangementOf(user, params.orderId),
  });

  api.route({
    ...common,
    method: "post",
    path: "/buyer/orders/{orderId}/loads",
    summary: "Ask drivers to bring your order",
    description:
      "You pay the driver the vehicle's price on delivery. Refusals: 403 `FEATURE_OFF`; 409 `NO_DETAILS_YET` until the supplier gives the weight and address, `OTHER_WAY`, `ORDER_NOT_CONFIRMED`, `LOAD_EXISTS`; 422 `NOT_OFFERED`, `TOO_HEAVY`.",
    body: S.BuyerLoadInput,
    response: { status: 201, description: "On the board.", schema: S.Arrangement },
    errors: [403, 404, 409],
    handler: async ({ user, params, body }) => {
      const own = await boughtOrder(user, params.orderId);
      await assertFeature(own.supplier, "delivery");
      await postLoad(
        own,
        "buyer",
        async (tx) => {
          const handover = await tx.handover.findUnique({ where: { orderId: own.id } });
          if (!handover) throw conflict("NO_DETAILS_YET", "The supplier hasn't given the weight and the pickup address yet.");
          const { weightKg, pickupAddress, pickupArea, readyAt, note } = handover;
          // The buyer may come back to it later: what was ready before is ready now.
          return { ...body, weightKg, pickupAddress, pickupArea, note, readyAt: new Date(Math.max(readyAt.getTime(), Date.now())) };
        },
        user.id,
      );
      return arrangementOf(user, own.id);
    },
  });

  const loadRoute = { tags: ["Buyer"], access: "authenticated" as const, method: "post" as const, params: S.LoadParams, errors: [404, 409] as (404 | 409)[] };

  api.route({
    ...loadRoute,
    path: "/buyer/loads/{loadId}/choose",
    summary: "Choose the driver",
    description: "They get an SMS and see the addresses. 409 `LOAD_CHANGED`, `DRIVER_BUSY` as for suppliers.",
    body: S.ChooseInput,
    response: { status: 200, description: "Chosen.", schema: S.Arrangement },
    handler: async ({ user, params, body }) => {
      const { orderId } = await postedLoad(user, params.loadId);
      await notify("chosen", await chooseDriver(params.loadId, body.requestId, user.id));
      return arrangementOf(user, orderId);
    },
  });

  api.route({
    ...loadRoute,
    path: "/buyer/loads/{loadId}/drop",
    summary: "Take the load back from the driver before pickup and choose again",
    response: { status: 200, description: "Back on the board.", schema: S.Arrangement },
    handler: async ({ user, params }) => {
      const { orderId } = await postedLoad(user, params.loadId);
      await notify("load_cancelled", (await reopenLoad(params.loadId, "buyer_dropped", user.id)).user);
      return arrangementOf(user, orderId);
    },
  });

  api.route({
    ...loadRoute,
    path: "/buyer/loads/{loadId}/cancel",
    summary: "Stop asking drivers, before pickup",
    response: { status: 200, description: "Off the board.", schema: S.Arrangement },
    handler: async ({ user, params }) => {
      const { orderId } = await postedLoad(user, params.loadId);
      const driver = await cancelLoad(params.loadId, user.id);
      if (driver) await notify("load_cancelled", driver);
      return arrangementOf(user, orderId);
    },
  });
}

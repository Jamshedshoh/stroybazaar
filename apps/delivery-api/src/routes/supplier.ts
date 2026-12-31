import { prisma, type Order, type Supplier } from "@stroybazaar/db";
import {
  assertFeature,
  featuresOf,
  notFound,
  SupplierHeader,
  supplierIdOf,
  unprocessable,
  type ApiRouter,
  type AuthUser,
  type SupplierHeaders,
} from "@stroybazaar/server";
import { sortCandidates } from "@stroybazaar/shared";
import { cancelLoad, chooseDriver, isStale, pastBefore, postLoad, rateDriver, reopenLoad, otherWay } from "../loads";
import type { Notify } from "../notices";
import * as S from "../schemas";
import { candidatesFor, needsReminder, serializeHandover, serializeSupplierLoad, sizeRef, supplierLoadInclude } from "../serializers";

/** Cash on delivery is paid to the supplier, never to a driver: they say it is settled before a driver is asked. */
export function assertPaymentAgreed(order: Pick<Order, "paymentMethod">, agreed: boolean) {
  if (order.paymentMethod === "cod" && !agreed) {
    throw unprocessable("PAYMENT_NOT_AGREED", "Drivers don't collect money for goods. Agree with the buyer how they pay you first.");
  }
}

export async function ownOrder(user: AuthUser, headers: SupplierHeaders, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, supplierId: supplierIdOf(user, headers) }, include: { supplier: true } });
  if (!order) throw notFound("Order");
  return order;
}

async function ownLoad(user: AuthUser, headers: SupplierHeaders, loadId: string) {
  const load = await prisma.load.findFirst({ where: { id: loadId, supplierId: supplierIdOf(user, headers) }, include: supplierLoadInclude });
  if (!load) throw notFound("Load");
  return load;
}

/** A load the supplier posted: the buyer's own is theirs to manage. */
async function arrangedLoad(user: AuthUser, headers: SupplierHeaders, loadId: string) {
  const load = await ownLoad(user, headers, loadId);
  if (load.arrangedBy !== "supplier") throw otherWay();
  return load;
}

/** What each order's delivery card needs. The number of questions to the databases doesn't grow with the orders. */
async function deliveriesOf(supplier: Supplier, orders: Pick<Order, "id" | "city">[]) {
  const cities = [...new Set(orders.map((order) => order.city))];
  const [features, prices, pickups, places, handovers, loads] = await Promise.all([
    featuresOf(supplier),
    prisma.deliveryPrice.findMany({ where: { city: { in: cities }, size: { active: true } }, include: { size: true }, orderBy: [{ size: { position: "asc" } }, { size: { maxKg: "asc" } }] }),
    Promise.all(cities.map((city) => prisma.load.findFirst({ where: { supplierId: supplier.id, city }, orderBy: { createdAt: "desc" }, select: { city: true, pickupAddress: true, pickupArea: true } }))),
    prisma.supplierPickup.findMany({ where: { supplierId: supplier.id, city: { in: cities } } }),
    prisma.handover.findMany({ where: { orderId: { in: orders.map((order) => order.id) } } }),
    prisma.load.findMany({ where: { orderId: { in: orders.map((order) => order.id) } }, orderBy: { createdAt: "desc" }, include: supplierLoadInclude }),
  ]);
  return orders.map((order) => {
    const last = pickups.find((pickup) => pickup?.city === order.city);
    const place = places.find((row) => row.city === order.city);
    const handover = handovers.find((row) => row.orderId === order.id);
    const load = loads.find((row) => row.orderId === order.id) ?? null;
    return {
      orderId: order.id,
      enabled: features.includes("delivery"),
      offers: prices.filter((price) => price.city === order.city).map((price) => ({ size: sizeRef(price.size), price: Number(price.amount) })),
      lastPickup: last ? { address: last.pickupAddress, area: last.pickupArea } : place ? { address: place.address, area: place.area } : null,
      handover: handover ? serializeHandover(handover) : null,
      load,
      remindToChoose: load?.arrangedBy === "supplier" && needsReminder(load),
    };
  });
}

export function registerSupplierRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };
  const reload = async (user: AuthUser, headers: SupplierHeaders, loadId: string) => serializeSupplierLoad(await ownLoad(user, headers, loadId));

  api.route({
    ...common,
    method: "get",
    path: "/supplier/orders/{orderId}/delivery",
    summary: "An order's delivery: what can be ordered, and its load",
    params: S.OrderParams,
    response: { status: 200, description: "OK.", schema: S.OrderDelivery },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const order = await ownOrder(user, headers, params.orderId);
      const [delivery] = await deliveriesOf(order.supplier, [order]);
      const { orderId: _, load, ...rest } = delivery!;
      return { ...rest, load: load && serializeSupplierLoad(load) };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/deliveries",
    summary: "The deliveries of several orders at once, with the drivers asking",
    description: "In the order asked. Orders that aren't yours are left out.",
    query: S.DeliveriesQuery,
    response: { status: 200, description: "OK.", schema: S.OrderDeliveryItem.array() },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      const supplierId = supplierIdOf(user, headers);
      const found = await prisma.order.findMany({ where: { id: { in: query.orderIds }, supplierId }, include: { supplier: true } });
      const [own] = found;
      if (!own) return [];
      const deliveries = await deliveriesOf(own.supplier, query.orderIds.flatMap((id) => found.find((order) => order.id === id) ?? []));
      const loads = deliveries.flatMap(({ load }) => load ?? []);
      const candidatesOf = await candidatesFor(loads, { supplierId });
      return deliveries.map(({ load, ...delivery }) => ({
        ...delivery,
        load: load && serializeSupplierLoad(load),
        candidates: load?.status === "open" && load.arrangedBy === "supplier" && !isStale(load) ? sortCandidates(candidatesOf(load), "soonest") : [],
      }));
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/loads",
    summary: "Put an accepted order on the load board",
    description:
      "The price is the size's price in the order's city now; you pay it to the driver. Refusals: 403 `FEATURE_OFF`; 409 `ORDER_NOT_CONFIRMED`, `LOAD_EXISTS`, and `OTHER_WAY` when the buyer picks it up or chooses the driver; 422 `NOT_OFFERED`, `TOO_HEAVY`, `BAD_READY_TIME`, and `PAYMENT_NOT_AGREED` for a cash on delivery order without `goodsPaymentAgreed`.",
    params: S.OrderParams,
    body: S.LoadInput,
    response: { status: 201, description: "On the board.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const { supplier, ...own } = await ownOrder(user, headers, params.orderId);
      await assertFeature(supplier, "delivery");
      const readyAt = new Date(body.readyAt);
      if (readyAt < pastBefore()) throw unprocessable("BAD_READY_TIME", "Choose a ready time that hasn't passed.");
      const { goodsPaymentAgreed, note, readyAt: _, ...load } = body;
      const id = await postLoad(own, "supplier", { ...load, readyAt, note: note || null }, user.id, (order) => assertPaymentAgreed(order, goodsPaymentAgreed));
      return reload(user, headers, id);
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/supplier/loads/{loadId}/candidates",
    summary: "Drivers asking for your load",
    params: S.LoadParams,
    query: S.CandidatesQuery,
    response: { status: 200, description: "OK, sorted.", schema: S.Candidate.array() },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, query }) => {
      const load = await arrangedLoad(user, headers, params.loadId);
      return sortCandidates((await candidatesFor([load], { supplierId: load.supplierId }))(load), query.sort);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/loads/{loadId}/choose",
    summary: "Choose the driver",
    description: "They get an SMS and see the address. 409 `LOAD_CHANGED` when someone chose first or the driver stopped asking, 409 `DRIVER_BUSY` when they took another load near that time.",
    params: S.LoadParams,
    body: S.ChooseInput,
    response: { status: 200, description: "Chosen.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      await arrangedLoad(user, headers, params.loadId);
      await notify("chosen", await chooseDriver(params.loadId, body.requestId, user.id));
      return reload(user, headers, params.loadId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/loads/{loadId}/drop",
    summary: "Take the load back from the driver before pickup and choose again",
    params: S.LoadParams,
    response: { status: 200, description: "Back on the board.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      await arrangedLoad(user, headers, params.loadId);
      await notify("load_cancelled", (await reopenLoad(params.loadId, "supplier_dropped", user.id)).user);
      return reload(user, headers, params.loadId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/loads/{loadId}/cancel",
    summary: "Take the order off the load board before pickup",
    params: S.LoadParams,
    response: { status: 200, description: "Cancelled.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      await arrangedLoad(user, headers, params.loadId);
      const driver = await cancelLoad(params.loadId, user.id);
      if (driver) await notify("load_cancelled", driver);
      return reload(user, headers, params.loadId);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/loads/{loadId}/rating",
    summary: "Rate the driver after delivery",
    params: S.LoadParams,
    body: S.RatingInput,
    response: { status: 201, description: "Rated.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      await rateDriver(await ownLoad(user, headers, params.loadId), "supplier", body);
      return reload(user, headers, params.loadId);
    },
  });
}

import { prisma, type Order, type Supplier } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import {
  assertFeature,
  conflict,
  featuresOf,
  notFound,
  SupplierHeader,
  supplierIdOf,
  unitNameInclude,
  unitNameOf,
  unprocessable,
  type ApiRouter,
  type AuthUser,
  type SupplierHeaders,
} from "@stroybazaar/server";
import { CHOOSE_REMINDER_MINUTES, sortCandidates } from "@stroybazaar/shared";
import { canBeChosen, cancelLoad, chooseDriver, endLoad, historyOf, isStale, onLoadOf, pastBefore, rateDriver, reopenLoad } from "../loads";
import type { Notify } from "../notices";
import { phonesOf } from "../people";
import * as S from "../schemas";
import { serializeSupplierLoad, sizeRef, supplierLoadInclude } from "../serializers";

async function ownOrder(user: AuthUser, headers: SupplierHeaders, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, supplierId: supplierIdOf(user, headers) }, include: { supplier: true, lines: { include: { product: { include: unitNameInclude } } } } });
  if (!order) throw notFound("Order");
  return order;
}

async function ownLoad(user: AuthUser, headers: SupplierHeaders, loadId: string) {
  const load = await stroyporter.load.findFirst({ where: { id: loadId, supplierId: supplierIdOf(user, headers) }, include: supplierLoadInclude });
  if (!load) throw notFound("Load");
  return load;
}

const show = async (load: Awaited<ReturnType<typeof ownLoad>>) => serializeSupplierLoad(load, await phonesOf([load.driver]));

type OwnLoad = Awaited<ReturnType<typeof ownLoad>>;

/** What each order's delivery card needs. The number of questions to the databases doesn't grow with the orders. */
async function deliveriesOf(supplier: Supplier, orders: Pick<Order, "id" | "city">[]) {
  const cities = [...new Set(orders.map((order) => order.city))];
  const [features, prices, pickups, loads] = await Promise.all([
    featuresOf(supplier),
    stroyporter.deliveryPrice.findMany({ where: { city: { in: cities }, size: { active: true } }, include: { size: true }, orderBy: [{ size: { position: "asc" } }, { size: { maxKg: "asc" } }] }),
    Promise.all(cities.map((city) => stroyporter.load.findFirst({ where: { supplierId: supplier.id, city }, orderBy: { createdAt: "desc" }, select: { city: true, pickupAddress: true, pickupArea: true } }))),
    stroyporter.load.findMany({ where: { orderId: { in: orders.map((order) => order.id) } }, orderBy: { createdAt: "desc" }, include: supplierLoadInclude }),
  ]);
  return orders.map((order) => {
    const last = pickups.find((pickup) => pickup?.city === order.city);
    const load = loads.find((row) => row.orderId === order.id) ?? null;
    return {
      orderId: order.id,
      enabled: features.includes("delivery"),
      offers: prices.filter((price) => price.city === order.city).map((price) => ({ size: sizeRef(price.size), price: Number(price.amount) })),
      lastPickup: last ? { address: last.pickupAddress, area: last.pickupArea } : null,
      load,
      remindToChoose: load?.status === "open" && !isStale(load) && Date.now() - load.createdAt.getTime() > CHOOSE_REMINDER_MINUTES * 60_000,
    };
  });
}

/** The drivers who can be chosen for each load, with their history. */
async function candidatesFor(loads: OwnLoad[], supplierId: string) {
  const requests = (load: OwnLoad) => load.requests.filter((request) => canBeChosen(load, request));
  const history = await historyOf([...new Set(loads.flatMap(requests).map((request) => request.driverId))], supplierId);
  return (load: OwnLoad) =>
    requests(load).map(({ id, driver, arriveAt }) => ({
      requestId: id, name: driver.name, size: sizeRef(driver.size), capacityKg: driver.capacityKg, ...history(driver.id), arriveAt: arriveAt.toISOString(),
    }));
}

export function registerSupplierRoutes(api: ApiRouter, notify: Notify) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };
  const reload = async (user: AuthUser, headers: SupplierHeaders, loadId: string) => show(await ownLoad(user, headers, loadId));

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
      return { ...rest, load: load && (await show(load)) };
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
      const [phoneOf, candidatesOf] = await Promise.all([phonesOf(loads.map((load) => load.driver)), candidatesFor(loads, supplierId)]);
      return deliveries.map(({ load, ...delivery }) => ({
        ...delivery,
        load: load && serializeSupplierLoad(load, phoneOf),
        candidates: load?.status === "open" && !isStale(load) ? sortCandidates(candidatesOf(load), "soonest") : [],
      }));
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/loads",
    summary: "Put an accepted order on the load board",
    description:
      "The price is the size's price in the order's city now; you pay it to the driver. Refusals: 403 `FEATURE_OFF`; 409 `ORDER_NOT_CONFIRMED`, `LOAD_EXISTS`; 422 `NOT_OFFERED`, `TOO_HEAVY`, `BAD_READY_TIME`, and `PAYMENT_NOT_AGREED` for a cash on delivery order without `goodsPaymentAgreed`.",
    params: S.OrderParams,
    body: S.LoadInput,
    response: { status: 201, description: "On the board.", schema: S.SupplierLoad },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const { supplier, lines, ...own } = await ownOrder(user, headers, params.orderId);
      await assertFeature(supplier, "delivery");
      const readyAt = new Date(body.readyAt);
      if (readyAt < pastBefore()) throw unprocessable("BAD_READY_TIME", "Choose a ready time that hasn't passed.");
      const price = await stroyporter.deliveryPrice.findFirst({ where: { sizeId: body.sizeId, city: own.city, size: { active: true } }, include: { size: true } });
      if (!price) throw unprocessable("NOT_OFFERED", "This vehicle size isn't offered in the order's city.");
      if (body.weightKg > price.size.maxKg) throw unprocessable("TOO_HEAVY", "This vehicle can't take that much. Choose a bigger one.", { maxKg: price.size.maxKg });

      const id = await onLoadOf(own.id, async (tx, order) => {
        const load = await tx.load.findUnique({ where: { activeOrderId: own.id } });
        if (order.status !== "confirmed") throw conflict("ORDER_NOT_CONFIRMED", "Only an accepted order that hasn't left yet can go on the load board.");
        if (load && !isStale(load)) throw conflict("LOAD_EXISTS", "This order is already on the load board.");
        if (order.paymentMethod === "cod" && !body.goodsPaymentAgreed) {
          throw unprocessable("PAYMENT_NOT_AGREED", "Drivers don't collect money for goods. Agree with the buyer how they pay you first.");
        }
        if (load) await endLoad(tx, load, "expired", { actorId: null });
        const created = await tx.load.create({
          data: {
            orderId: order.id, activeOrderId: order.id, supplierId: order.supplierId, city: order.city, sizeId: body.sizeId, price: price.amount,
            weightKg: body.weightKg, pickupAddress: body.pickupAddress, pickupArea: body.pickupArea, dropoffArea: body.dropoffArea, readyAt, note: body.note || null,
            buyerId: order.buyerId, deliveryAddress: order.deliveryAddress, cashOnDelivery: order.paymentMethod === "cod",
            goods: lines.map((line) => ({ name: line.product.name, quantity: Number(line.quantity), unit: unitNameOf(line.product) })),
            events: { create: { kind: "posted", actorId: user.id } },
          },
        });
        return created.id;
      });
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
      const load = await ownLoad(user, headers, params.loadId);
      return sortCandidates((await candidatesFor([load], load.supplierId))(load), query.sort);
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
      await ownLoad(user, headers, params.loadId);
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
      await ownLoad(user, headers, params.loadId);
      await notify("load_cancelled", await reopenLoad(params.loadId, "supplier_dropped", user.id));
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
      await ownLoad(user, headers, params.loadId);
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

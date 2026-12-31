import { Prisma, prisma, type City, type DeliveryWay, type Order } from "@stroybazaar/db";
import {
  conflict,
  endLoad,
  featuresOf,
  lockOrderAndLoad,
  notFound,
  offeredWays,
  SupplierHeader,
  supplierIdOf,
  unprocessable,
  type ApiRouter,
  type AuthUser,
  type OwnDriverCopy,
  type SupplierHeaders,
} from "@stroybazaar/server";
import { inTransaction, notConfirmed, otherWay, pastBefore, type Tx } from "../loads";
import type { TellBuyer } from "../notices";
import * as S from "../schemas";
import { serializeHandover } from "../serializers";
import { assertPaymentAgreed, ownOrder } from "./supplier";

export const driverHasLoad = () => conflict("DRIVER_HAS_LOAD", "A driver has this order. It moves on when the driver picks it up and delivers it.");

/** Changes a locked order. With `ending`, a load still on the board is cancelled; a driver who has the order stops it. */
export function changeOrder<T>(orderId: string, actorId: string, ending: boolean, work: (tx: Tx, order: Order) => Promise<T>): Promise<T> {
  return inTransaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    const result = await work(tx, order);
    if (load && load.status !== "open") throw driverHasLoad();
    if (load && !ending) throw conflict("LOAD_EXISTS", "This order is already on the load board.");
    if (load) await endLoad(tx, load, "cancelled", { actorId });
    return result;
  });
}

/** The cities a supplier serves where buyers couldn't order with what is set up. */
async function citiesWithoutWay(supplierId: string, cities: City[]) {
  const offered = await Promise.all(cities.map((city) => offeredWays([supplierId], city)));
  return cities.filter((_, i) => !offered[i]!.get(supplierId)?.ways.length);
}

async function settingsOf(supplierId: string) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { id: supplierId }, include: { pickups: { orderBy: { city: "asc" } } } });
  return {
    covered: supplier.ways.includes("supplier"),
    buyerDriver: supplier.ways.includes("buyer_driver"),
    pickup: supplier.ways.includes("pickup"),
    pickups: supplier.pickups.map(({ supplierId: _, ...place }) => place),
    cities: supplier.cities,
    driversOn: (await featuresOf(supplier)).includes("delivery"),
    citiesWithoutWay: await citiesWithoutWay(supplier.id, supplier.cities),
  };
}

const ownDriverFields = { id: true, name: true, phone: true, vehicle: true, plate: true } as const;

export function registerSupplierWayRoutes(api: ApiRouter, tellBuyer: TellBuyer) {
  const common = { tags: ["Supplier"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...common,
    method: "get",
    path: "/supplier/delivery-settings",
    summary: "How your orders can reach buyers",
    response: { status: 200, description: "OK.", schema: S.DeliverySettings },
    errors: [403, 409],
    handler: ({ user, headers }) => settingsOf(supplierIdOf(user, headers)),
  });

  api.route({
    ...common,
    method: "patch",
    path: "/supplier/delivery-settings",
    summary: "Say whether delivery is covered, and what else buyers can choose",
    description:
      "For new orders only. 422 `PICKUP_ADDRESS_REQUIRED` (with `details.cities`) when pickup or the buyer's driver has no address, and 422 `OTHER_WAY_REQUIRED` when delivery isn't covered and buyers would have no other way.",
    body: S.DeliverySettingsInput,
    response: { status: 200, description: "Saved.", schema: S.DeliverySettings },
    errors: [403, 409],
    handler: async ({ user, headers, body }) => {
      const supplierId = supplierIdOf(user, headers);
      const now = await settingsOf(supplierId);
      const next = { ...now, ...body };
      const places = [...new Map((body.pickups ?? now.pickups).map((place) => [place.city, { ...place, note: place.note || null }])).values()];
      const others = next.pickup || next.buyerDriver;
      if (!next.covered && !next.pickup && !(next.buyerDriver && now.driversOn)) {
        throw unprocessable("OTHER_WAY_REQUIRED", "When delivery isn't covered, let buyers pick up or choose a driver.");
      }
      const missing = now.cities.filter((city) => !places.some((place) => place.city === city));
      if (others && (places.length === 0 || (!next.covered && missing.length))) {
        throw unprocessable("PICKUP_ADDRESS_REQUIRED", "Add the pickup address first.", { cities: missing });
      }
      const ways: DeliveryWay[] = [...(next.covered ? ["supplier" as const] : []), ...(next.buyerDriver ? ["buyer_driver" as const] : []), ...(next.pickup ? ["pickup" as const] : [])];
      await prisma.$transaction([
        prisma.supplier.update({ where: { id: supplierId }, data: { ways } }),
        ...(body.pickups
          ? [prisma.supplierPickup.deleteMany({ where: { supplierId } }), prisma.supplierPickup.createMany({ data: places.map((place) => ({ ...place, supplierId })) })]
          : []),
      ]);
      return settingsOf(supplierId);
    },
  });

  // Own drivers ----------------------------------------------------------------------------------

  const ownDriver = async (user: AuthUser, headers: SupplierHeaders, id: string) => {
    const driver = await prisma.ownDriver.findFirst({ where: { id, supplierId: supplierIdOf(user, headers) } });
    if (!driver) throw notFound("Driver");
    return driver;
  };

  api.route({
    ...common,
    method: "get",
    path: "/supplier/own-drivers",
    summary: "Your own drivers",
    response: { status: 200, description: "OK, by name.", schema: S.OwnDriver.array() },
    errors: [403, 409],
    handler: ({ user, headers }) => prisma.ownDriver.findMany({ where: { supplierId: supplierIdOf(user, headers) }, select: ownDriverFields, orderBy: { name: "asc" } }),
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/own-drivers",
    summary: "Add a driver of your own",
    description: "They need no account and no vehicle test: you answer for them.",
    body: S.OwnDriverInput,
    response: { status: 201, description: "Added.", schema: S.OwnDriver },
    errors: [403, 409],
    handler: ({ user, headers, body }) => prisma.ownDriver.create({ data: { ...body, supplierId: supplierIdOf(user, headers) }, select: ownDriverFields }),
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/own-drivers/{id}",
    summary: "Change a driver of your own",
    description: "Orders they were already sent with keep the old details.",
    params: S.IdParams,
    body: S.OwnDriverInput,
    response: { status: 200, description: "Changed.", schema: S.OwnDriver },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      await ownDriver(user, headers, params.id);
      return prisma.ownDriver.update({ where: { id: params.id }, data: body, select: ownDriverFields });
    },
  });

  api.route({
    ...common,
    method: "delete",
    path: "/supplier/own-drivers/{id}",
    summary: "Remove a driver of your own",
    params: S.IdParams,
    response: { status: 204, description: "Removed." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      await ownDriver(user, headers, params.id);
      await prisma.ownDriver.deleteMany({ where: { id: params.id } });
    },
  });

  // Orders ---------------------------------------------------------------------------------------

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/own-driver",
    summary: "Say which of your own drivers brings an order",
    description: "The buyer sees them. An open load is taken off the board; 409 `DRIVER_HAS_LOAD` once a StroyBazaar driver was chosen, 409 `OTHER_WAY` when you don't bring this order.",
    params: S.OrderParams,
    body: S.SendOwnDriver,
    response: { status: 204, description: "Saved." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const chosen = body.ownDriverId === null ? null : await ownDriver(user, headers, body.ownDriverId);
      const copy: OwnDriverCopy | null = chosen && { name: chosen.name, phone: chosen.phone, vehicle: chosen.vehicle, plate: chosen.plate };
      await changeOrder(id, user.id, true, async (tx, order) => {
        if (order.way !== "supplier") throw otherWay();
        if (order.status !== "confirmed" && order.status !== "out_for_delivery") throw notConfirmed();
        await tx.order.update({ where: { id }, data: { ownDriver: copy ?? Prisma.DbNull } });
      });
    },
  });

  api.route({
    ...common,
    method: "put",
    path: "/supplier/orders/{orderId}/handover",
    summary: "Give a buyer who chooses the driver what they need",
    description: "The weight, where to collect it and when. It can be corrected until drivers are asked (409 `LOAD_EXISTS`). 422 `PAYMENT_NOT_AGREED`, `BAD_READY_TIME`.",
    params: S.OrderParams,
    body: S.HandoverInput,
    response: { status: 200, description: "Saved; the buyer is told the first time.", schema: S.Handover },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body: { goodsPaymentAgreed, note, ...body } }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const data = { ...body, readyAt: new Date(body.readyAt), note: note || null };
      const { handover, first } = await changeOrder(id, user.id, false, async (tx, order) => {
        if (order.way !== "buyer_driver") throw otherWay();
        if (order.status !== "confirmed") throw notConfirmed();
        assertPaymentAgreed(order, goodsPaymentAgreed);
        if (data.readyAt < pastBefore()) throw unprocessable("BAD_READY_TIME", "Choose a ready time that hasn't passed.");
        const before = await tx.handover.findUnique({ where: { orderId: id } });
        return { first: !before, handover: await tx.handover.upsert({ where: { orderId: id }, create: { orderId: id, ...data }, update: data }) };
      });
      if (first) await tellBuyer("details_ready", id);
      return serializeHandover(handover);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/ready",
    summary: "Tell the buyer their order can be picked up",
    description: "Move the order to `delivered` in supplier-api once it is handed over.",
    params: S.OrderParams,
    response: { status: 204, description: "Marked; the buyer is told the first time." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      const first = await changeOrder(id, user.id, true, async (tx, order) => {
        if (order.way !== "pickup") throw otherWay();
        if (order.status !== "confirmed") throw notConfirmed();
        if (order.pickupReadyAt) return false;
        await tx.order.update({ where: { id }, data: { pickupReadyAt: new Date() } });
        return true;
      });
      if (first) await tellBuyer("ready_for_pickup", id);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/supplier/orders/{orderId}/take-over",
    summary: "Deliver an accepted order yourself instead",
    description: "At your cost, after agreeing with the buyer. 409 `DRIVER_HAS_LOAD` once the buyer chose a driver; 422 `ADDRESS_REQUIRED` when the order has no address yet.",
    params: S.OrderParams,
    body: S.TakeOverInput,
    response: { status: 204, description: "You deliver it; the buyer is told." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const { id } = await ownOrder(user, headers, params.orderId);
      await changeOrder(id, user.id, true, async (tx, order) => {
        if (order.way === "supplier") throw otherWay();
        if (order.status !== "confirmed") throw notConfirmed();
        const deliveryAddress = body.deliveryAddress || order.deliveryAddress;
        if (!deliveryAddress) throw unprocessable("ADDRESS_REQUIRED", "Enter the delivery address.");
        await tx.order.update({ where: { id }, data: { way: "supplier", deliveryAddress, pickupAddress: null, pickupNote: null, pickupReadyAt: null } });
      });
      await tellBuyer("taken_over", id);
    },
  });
}

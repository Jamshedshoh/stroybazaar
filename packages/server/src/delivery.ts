// Where an order and its load on the delivery board change together. Used by supplier-api, api and
// delivery-api, always inside a transaction and in this lock order: order, load, driver.
import { Prisma, prisma, type City, type DeliveryWay, type Load, type LoadEventKind, type Order, type OrderEventKind, type OrderStatus } from "@stroybazaar/db";
import { conflict, notFound } from "./errors";
import { forgetPosition } from "./tracking";
import { z } from "./zod";

/** The ways buyers can choose today; `buyer_driver` is left on orders of the old load board. */
export type OfferedWay = Exclude<DeliveryWay, "buyer_driver">;

type Tx = Prisma.TransactionClient;

/** Load statuses in which a driver has the order in hand, so nobody else moves it. */
export const WITH_DRIVER = ["assigned", "picked_up"] as const;

export const orderChanged = () => conflict("ORDER_CHANGED", "The order was changed by someone else. Reload it.");

// The delivery price ------------------------------------------------------------------------------
// When the supplier doesn't cover delivery (`supplier_priced`), they say what it costs and the buyer accepts it before
// anything is sent. `total` stays the products'; the buyer pays the supplier `finalTotal`.

type Priced = Pick<Order, "way" | "status" | "total" | "createdAt" | "deliveryPrice" | "deliveryPricedAt" | "deliveryAcceptedAt" | "deliveryDeclinedAt" | "deliveryDeclineNote">;
const DAY_MS = 24 * 60 * 60 * 1000;
const EARLY: OrderStatus[] = ["placed", "confirmed"];

/** Whether the goods may go: every other way needs no price. */
export const priceAccepted = ({ way, deliveryAcceptedAt }: Pick<Order, "way" | "deliveryAcceptedAt">) => way !== "supplier_priced" || deliveryAcceptedAt !== null;
export const priceNotAccepted = () => conflict("PRICE_NOT_ACCEPTED", "The buyer hasn't accepted the delivery price yet.");

/** Either side can end the order until a price is accepted. */
export const canCancel = (order: Pick<Order, "way" | "status" | "deliveryAcceptedAt">) => EARLY.includes(order.status) && !priceAccepted(order);

export const DeliveryTerms = z
  .object({
    state: z.enum(["needs_price", "waiting_buyer", "declined", "accepted"]).openapi({ description: "needs_price and declined wait for the supplier, waiting_buyer for the buyer." }),
    price: z.number().nullable(),
    declineNote: z.string().nullable(),
    overdue: z.boolean().openapi({ description: "It has waited for more than a day." }),
  })
  .openapi("DeliveryTerms", { description: "What the buyer pays for delivery when the supplier doesn't cover it." });

export const OrderCancelled = z.object({ by: z.enum(["supplier", "buyer"]), reason: z.string().nullable(), at: z.string().openapi({ format: "date-time" }) }).openapi("OrderCancelled");

/** Fields every API shows of an order: what delivery costs the buyer, what they pay in all, and how it was cancelled. */
export const orderTermsSchema = {
  finalTotal: z.number().openapi({ example: 4150, description: "What the buyer pays the supplier: `total` and the delivery price, if there is one." }),
  delivery: z.union([DeliveryTerms, z.null()]).openapi({ description: "Null when delivery costs the buyer nothing or they pick it up." }),
  canCancel: z.boolean(),
  cancelled: z.union([OrderCancelled, z.null()]),
};

export function orderTerms(order: Priced & Pick<Order, "cancelledAt" | "cancelledBy" | "cancelReason">, now = new Date()) {
  const price = order.way === "supplier_priced" && order.deliveryPrice ? order.deliveryPrice.toNumber() : null;
  const state = order.deliveryAcceptedAt ? ("accepted" as const) : order.deliveryDeclinedAt ? ("declined" as const) : price === null ? ("needs_price" as const) : ("waiting_buyer" as const);
  const since = { needs_price: order.createdAt, waiting_buyer: order.deliveryPricedAt, declined: order.deliveryDeclinedAt, accepted: null }[state];
  return {
    finalTotal: price === null ? order.total.toNumber() : order.total.plus(order.deliveryPrice!).toNumber(),
    delivery:
      order.way === "supplier_priced"
        ? { state, price, declineNote: order.deliveryDeclineNote, overdue: EARLY.includes(order.status) && since !== null && now.getTime() - since.getTime() > DAY_MS }
        : null,
    canCancel: canCancel(order),
    cancelled: order.cancelledAt && order.cancelledBy && { by: order.cancelledBy, reason: order.cancelReason, at: order.cancelledAt.toISOString() },
  };
}

/** An order without a delivery price: as it starts, and when it reaches the buyer another way. */
export const NO_PRICE = { deliveryPrice: null, deliveryPricedAt: null, deliveryAcceptedAt: null, deliveryDeclinedAt: null, deliveryDeclineNote: null };

/** Keeps what happened to an order's delivery, for admins. */
export const addOrderEvent = (tx: Tx, orderId: string, kind: OrderEventKind, more: { actorId: string | null; amount?: Prisma.Decimal | number; note?: string | null }) =>
  tx.orderEvent.create({ data: { orderId, kind, ...more } });

/**
 * The one step supplier staff or a moderator may move an order by hand. A picked-up order skips "out for delivery"; one
 * with a delivery price waits until the buyer accepts it. `buyer_driver` orders, from before, move with their driver.
 * `confirmed_receipt` belongs to the buyer.
 */
export function nextStepOf(order: Pick<Order, "way" | "status" | "deliveryAcceptedAt">): "confirmed" | "out_for_delivery" | "delivered" | null {
  const { way, status } = order;
  if (status === "placed") return "confirmed";
  if (!priceAccepted(order)) return null;
  if (way === "pickup") return status === "confirmed" ? "delivered" : null;
  if (way === "buyer_driver") return null;
  return status === "confirmed" ? "out_for_delivery" : status === "out_for_delivery" ? "delivered" : null;
}

/** The supplier's own driver as an order keeps them. */
export type OwnDriverCopy = { name: string; phone: string; vehicle: string; plate: string };
export const ownDriverOf = (order: Pick<Order, "ownDriver">) => order.ownDriver as OwnDriverCopy | null;

/** Where the supplier's own driver collects the order. */
export const driverPickupOf = (order: Pick<Order, "driverPickup">) => order.driverPickup as { address: string; note: string | null } | null;

/** Where and when the buyer picks the order up; null when they don't. */
export const pickupOf = (order: Pick<Order, "way" | "pickupAddress" | "pickupNote" | "pickupReadyAt">) =>
  order.way === "pickup" ? { address: order.pickupAddress ?? "", note: order.pickupNote, readyAt: order.pickupReadyAt?.toISOString() ?? null } : null;

/**
 * What a buyer in `city` can pick at checkout for each supplier: the supplier delivers, at their cost or for a price the buyer
 * accepts later, or the buyer picks it up where there is an address. `prices` are what such a delivery usually costs there.
 */
export async function offeredWays(supplierIds: string[], city: City) {
  const [suppliers, prices] = await Promise.all([
    prisma.supplier.findMany({ where: { id: { in: supplierIds } }, include: { pickups: { where: { city } } } }),
    prisma.deliveryPrice.findMany({ where: { city, size: { active: true } }, include: { size: true }, orderBy: [{ size: { position: "asc" } }, { size: { maxKg: "asc" } }] }),
  ]);
  return new Map(
    suppliers.map((supplier) => {
      const [pickup = null] = supplier.pickups;
      const covered = coversDelivery(supplier);
      const ways: OfferedWay[] = [covered ? "supplier" : "supplier_priced", ...(pickup ? (["pickup"] as const) : [])];
      return [supplier.id, { ways, pickup, prices: covered ? [] : prices }] as const;
    }),
  );
}

/** Whether the supplier brings orders at their own cost. */
export const coversDelivery = (supplier: { ways: DeliveryWay[] }) => supplier.ways.includes("supplier");

/** Locks the order, then its active load (open, assigned or picked up) if it has one. */
export async function lockOrderAndLoad(tx: Tx, orderId: string): Promise<{ order: Order; load: Load | null }> {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order");
  await tx.$queryRaw`SELECT 1 FROM "Load" WHERE "activeOrderId" = ${orderId} FOR UPDATE`;
  return { order, load: await tx.load.findUnique({ where: { activeOrderId: orderId } }) };
}

/** Ends an active load. Drivers still waiting are told they weren't chosen; the event keeps who did it. */
export async function endLoad(
  tx: Tx,
  load: Pick<Load, "id" | "driverId">,
  status: "delivered" | "cancelled" | "expired",
  by: { actorId: string | null; note?: string; kind?: LoadEventKind; at?: Date },
): Promise<void> {
  const now = by.at ?? new Date();
  await tx.load.update({
    where: { id: load.id },
    data: { status, activeOrderId: null, closedAt: now, ...(status === "delivered" && { deliveredAt: now }) },
  });
  await tx.loadRequest.updateMany({ where: { loadId: load.id, status: "waiting" }, data: { status: "not_chosen" } });
  await tx.loadEvent.create({
    data: { loadId: load.id, kind: by.kind ?? status, driverId: load.driverId, actorId: by.actorId, note: by.note ?? null, createdAt: now },
  });
}

/**
 * Moves an order one step by hand (supplier staff or a moderator). While a driver has the load only the
 * driver's own steps move it (409 `DRIVER_HAS_LOAD`); a load still on the board is cancelled, as the
 * supplier delivers the order themselves. The supplier's own driver moves it the same way: `check` refuses anyone else.
 */
export async function moveOrderByHand(orderId: string, from: OrderStatus, to: OrderStatus, actorId: string, check?: (tx: Tx, order: Order) => Promise<void>): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    await check?.(tx, order);
    if (load && load.status !== "open") {
      throw conflict("DRIVER_HAS_LOAD", "A driver has this order. It moves on when the driver picks it up and delivers it.");
    }
    if (order.status !== from || nextStepOf(order) !== to) throw orderChanged();
    const now = new Date();
    const step = { out_for_delivery: { goodsPickedUpAt: now }, delivered: { goodsDeliveredAt: now } }[to as string];
    await tx.order.update({ where: { id: orderId }, data: { status: to, ...step } });
    if (to === "delivered") await forgetPosition(tx, { id: orderId });
    if (step) await addOrderEvent(tx, orderId, to === "delivered" ? "delivered" : "picked_up", { actorId });
    if (load) await endLoad(tx, load, "cancelled", { actorId });
  });
}

/** The buyer has the goods: the order is received, and its load ends (delivered if a driver had picked it up). */
export async function receiveOrder(orderId: string, confirmable: readonly OrderStatus[], actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    // Confirmed meanwhile: that confirmation keeps its own time.
    if (!confirmable.includes(order.status)) return;
    if (!priceAccepted(order)) throw priceNotAccepted();
    const now = new Date();
    await tx.order.update({ where: { id: orderId }, data: { status: "confirmed_receipt", receiptConfirmedAt: now, goodsDeliveredAt: order.goodsDeliveredAt ?? now } });
    await forgetPosition(tx, { id: orderId });
    if (load) await endLoad(tx, load, load.status === "picked_up" ? "delivered" : "cancelled", { actorId });
    // The driver may be on the way for nothing. Only delivery-api can text them: tellDrivers() there does.
    if (load?.status === "assigned") await tx.load.update({ where: { id: load.id }, data: { tellDriver: true } });
  });
}

// Where an order and its load on the delivery board change together. Used by supplier-api, api and
// delivery-api, always inside a transaction and in this lock order: order, load, driver.
import { Prisma, prisma, type City, type DeliveryWay, type Load, type LoadEventKind, type Order, type OrderStatus } from "@stroybazaar/db";
import { conflict, notFound } from "./errors";
import { hasFeature, loadFeatureFlags } from "./features";

type Tx = Prisma.TransactionClient;

/** Load statuses in which a driver has the order in hand, so nobody else moves it. */
export const WITH_DRIVER = ["assigned", "picked_up"] as const;

export const orderChanged = () => conflict("ORDER_CHANGED", "The order was changed by someone else. Reload it.");

/**
 * The one step supplier staff or a moderator may move an order by hand. A picked-up order skips "out for delivery"; one
 * whose driver the buyer chooses moves with that driver. `confirmed_receipt` belongs to the buyer.
 */
export function nextStepOf({ way, status }: Pick<Order, "way" | "status">): "confirmed" | "out_for_delivery" | "delivered" | null {
  if (status === "placed") return "confirmed";
  if (way === "pickup") return status === "confirmed" ? "delivered" : null;
  if (way === "buyer_driver") return null;
  return status === "confirmed" ? "out_for_delivery" : status === "out_for_delivery" ? "delivered" : null;
}

/** The supplier's own driver as an order keeps them. */
export type OwnDriverCopy = { name: string; phone: string; vehicle: string; plate: string };
export const ownDriverOf = (order: Pick<Order, "ownDriver">) => order.ownDriver as OwnDriverCopy | null;

/** Where and when the buyer picks the order up; null when they don't. */
export const pickupOf = (order: Pick<Order, "way" | "pickupAddress" | "pickupNote" | "pickupReadyAt">) =>
  order.way === "pickup" ? { address: order.pickupAddress ?? "", note: order.pickupNote, readyAt: order.pickupReadyAt?.toISOString() ?? null } : null;

/** What a buyer in `city` can pick at checkout for each supplier. No ways: delivery isn't covered and nothing else is set up there. */
export async function offeredWays(supplierIds: string[], city: City) {
  const [suppliers, flags, prices] = await Promise.all([
    prisma.supplier.findMany({ where: { id: { in: supplierIds } }, include: { pickups: { where: { city } } } }),
    loadFeatureFlags(),
    prisma.deliveryPrice.findMany({ where: { city, size: { active: true } }, include: { size: true }, orderBy: [{ size: { position: "asc" } }, { size: { maxKg: "asc" } }] }),
  ]);
  return new Map(
    suppliers.map((supplier) => {
      const [pickup = null] = supplier.pickups;
      const possible: Record<DeliveryWay, boolean> = {
        supplier: true,
        buyer_driver: pickup !== null && prices.length > 0 && hasFeature(flags, supplier, "delivery"),
        pickup: pickup !== null,
      };
      const ways = (["supplier", "buyer_driver", "pickup"] as const).filter((way) => supplier.ways.includes(way) && possible[way]);
      return [supplier.id, { ways, pickup: ways.includes("pickup") ? pickup : null, prices: ways.includes("buyer_driver") ? prices : [] }] as const;
    }),
  );
}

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
 * supplier delivers the order themselves.
 */
export async function moveOrderByHand(orderId: string, from: OrderStatus, to: OrderStatus, actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    if (load && load.status !== "open") {
      throw conflict("DRIVER_HAS_LOAD", "A driver has this order. It moves on when the driver picks it up and delivers it.");
    }
    if (order.status !== from || nextStepOf(order) !== to) throw orderChanged();
    await tx.order.update({ where: { id: orderId }, data: { status: to } });
    if (load) await endLoad(tx, load, "cancelled", { actorId });
  });
}

/** The buyer has the goods: the order is received, and its load ends (delivered if a driver had picked it up). */
export async function receiveOrder(orderId: string, confirmable: readonly OrderStatus[], actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    // Confirmed meanwhile: that confirmation keeps its own time.
    if (!confirmable.includes(order.status)) return;
    await tx.order.update({ where: { id: orderId }, data: { status: "confirmed_receipt", receiptConfirmedAt: new Date() } });
    if (load) await endLoad(tx, load, load.status === "picked_up" ? "delivered" : "cancelled", { actorId });
    // The driver may be on the way for nothing. Only delivery-api can text them: tellDrivers() there does.
    if (load?.status === "assigned") await tx.load.update({ where: { id: load.id }, data: { tellDriver: true } });
  });
}

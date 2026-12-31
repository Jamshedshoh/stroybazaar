// What an order's delivery by a driver means for the order. The load itself is in the delivery service's own
// database (packages/delivery-db); the order's OrderDelivery row says whether a driver has it, so supplier-api and
// api never need that service. Whoever changes either one locks the order first.
import { Prisma, prisma, type LoadStatus, type OrderStatus } from "@stroybazaar/db";
import { conflict, notFound } from "./errors";

type Tx = Prisma.TransactionClient;

/** Load statuses in which a driver has the order in hand, so nobody else moves it. */
export const WITH_DRIVER = ["assigned", "picked_up"] as const;
/** The driver is still being looked for, or has it: the delivery can end now. */
const ACTIVE: readonly LoadStatus[] = ["open", ...WITH_DRIVER];

export const orderChanged = () => conflict("ORDER_CHANGED", "The order was changed by someone else. Reload it.");

export type LockedOrder = Prisma.OrderGetPayload<{ include: { delivery: true } }>;

/** Locks the order and reads it with its delivery. */
export async function lockOrder(tx: Tx, orderId: string): Promise<LockedOrder> {
  await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { delivery: true } });
  if (!order) throw notFound("Order");
  return order;
}

/** Ends an order's running delivery from this side; delivery-api ends the load when it sees `loadBehind`. */
async function endDelivery(tx: Tx, { id, delivery }: LockedOrder, status: "delivered" | "cancelled", actorId: string) {
  if (!delivery || !ACTIVE.includes(delivery.status)) return;
  await tx.orderDelivery.update({ where: { orderId: id }, data: { status, loadBehind: true, endedById: actorId, endedAt: new Date() } });
}

/**
 * Moves an order one step by hand (supplier staff or a moderator). While a driver has the load only the
 * driver's own steps move it (409 `DRIVER_HAS_LOAD`); a load still on the board is cancelled, as the
 * supplier delivers the order themselves.
 */
export async function moveOrderByHand(orderId: string, from: OrderStatus, to: OrderStatus, actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    if (WITH_DRIVER.some((status) => status === order.delivery?.status)) {
      throw conflict("DRIVER_HAS_LOAD", "A driver has this order. It moves on when the driver picks it up and delivers it.");
    }
    if (order.status !== from) throw orderChanged();
    await tx.order.update({ where: { id: orderId }, data: { status: to } });
    await endDelivery(tx, order, "cancelled", actorId);
  });
}

/** The buyer has the goods: the order is received, and its delivery ends (delivered if a driver had picked it up). */
export async function receiveOrder(orderId: string, confirmable: readonly OrderStatus[], actorId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId);
    // Confirmed meanwhile: that confirmation keeps its own time.
    if (!confirmable.includes(order.status)) return;
    await tx.order.update({ where: { id: orderId }, data: { status: "confirmed_receipt", receiptConfirmedAt: new Date() } });
    await endDelivery(tx, order, order.delivery?.status === "picked_up" ? "delivered" : "cancelled", actorId);
  });
}

/** An order with a load that led, or may still lead, to a delivery by a driver. */
export const hasDelivery = (delivery: { status: LoadStatus } | null) => delivery !== null && delivery.status !== "cancelled" && delivery.status !== "expired";

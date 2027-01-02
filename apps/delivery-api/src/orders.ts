// Changing an order from delivery-api: whose it is, and doing it under the order's lock.
import { prisma, type Order } from "@stroybazaar/db";
import { conflict, endLoad, lockOrderAndLoad, notFound, supplierIdOf, type AuthUser, type SupplierHeaders } from "@stroybazaar/server";
import { inTransaction, type Tx } from "./loads";

export const otherWay = () => conflict("OTHER_WAY", "This order reaches the buyer another way.");
export const notConfirmed = () => conflict("ORDER_NOT_CONFIRMED", "This is only for an accepted order that hasn't left yet.");
export const priceIsAccepted = () => conflict("PRICE_ACCEPTED", "The buyer has accepted the price: it can't change any more.");

export async function ownOrder(user: AuthUser, headers: SupplierHeaders, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, supplierId: supplierIdOf(user, headers) }, select: { id: true } });
  if (!order) throw notFound("Order");
  return order;
}

export async function boughtOrder(user: AuthUser, orderId: string) {
  const order = await prisma.order.findFirst({ where: { id: orderId, buyerId: user.id }, select: { id: true, supplierId: true, city: true } });
  if (!order) throw notFound("Order");
  return order;
}

/** Changes a locked order. A driver from the old load board who has it stops that. */
export function changeOrder<T>(orderId: string, actorId: string, work: (tx: Tx, order: Order) => Promise<T>): Promise<T> {
  return inTransaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, orderId);
    const result = await work(tx, order);
    if (load && load.status !== "open") throw conflict("DRIVER_HAS_LOAD", "A driver has this order. It moves on when the driver picks it up and delivers it.");
    if (load) await endLoad(tx, load, "cancelled", { actorId });
    return result;
  });
}

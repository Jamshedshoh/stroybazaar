// The steps of loads that had a driver when the load board closed. Each one locks the order, then the load, and reads what it
// decides on after the lock, so two people acting at once get one clear result.
import { prisma, Prisma, type Load, type Order } from "@stroybazaar/db";
import { conflict, endLoad, lockOrderAndLoad, notFound, unitNameInclude } from "@stroybazaar/server";
import { isLate } from "@stroybazaar/shared";

export type Tx = Prisma.TransactionClient;

export const loadChanged = () => conflict("LOAD_CHANGED", "This load has changed meanwhile. Reload the page.");
export const goodsInclude = {
  size: true,
  order: { include: { lines: { include: { product: { include: unitNameInclude } } } } },
} satisfies Prisma.LoadInclude;

const isDeadlock = (error: unknown) => {
  const { code, meta, message } = error as { code?: string; meta?: { code?: string }; message?: string };
  return code === "P2034" || meta?.code === "40P01" || /deadlock detected/i.test(message ?? "");
};

/** A transaction run again when Postgres breaks a deadlock. */
export async function inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(work);
    } catch (error) {
      if (attempt >= 4 || !isDeadlock(error)) throw error;
    }
  }
}

/** Runs `work` with the load and its order locked. 409 `LOAD_CHANGED` when the load has ended. */
export async function withLoad<T>(loadId: string, work: (tx: Tx, load: Load, order: Order) => Promise<T>): Promise<T> {
  const found = await prisma.load.findUnique({ where: { id: loadId }, select: { orderId: true } });
  if (!found) throw notFound("Load");
  return inTransaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, found.orderId);
    if (load?.id !== loadId) throw loadChanged();
    return work(tx, load, order);
  });
}

export async function pickUp(loadId: string, actorId: string) {
  await withLoad(loadId, async (tx, load, order) => {
    if (load.status !== "assigned" || order.status !== "confirmed") throw loadChanged();
    const now = new Date();
    await tx.load.update({ where: { id: loadId }, data: { status: "picked_up", pickedUpAt: now } });
    await tx.order.update({ where: { id: order.id }, data: { status: "out_for_delivery" } });
    const late = load.arriveAt !== null && isLate(load.arriveAt, now);
    await tx.loadEvent.create({ data: { loadId, kind: "picked_up", driverId: load.driverId, actorId, late } });
  });
}

export async function deliver(loadId: string, actorId: string) {
  await withLoad(loadId, async (tx, load, order) => {
    if (load.status !== "picked_up" || order.status !== "out_for_delivery") throw loadChanged();
    await tx.order.update({ where: { id: order.id }, data: { status: "delivered" } });
    await endLoad(tx, load, "delivered", { actorId });
  });
}

/** The driver's account when a load ends without a delivery and they should be told; null otherwise. */
const driverToTell = async (tx: Tx, load: Load) =>
  load.driverId ? (await tx.driver.findUniqueOrThrow({ where: { id: load.driverId }, include: { user: true } })).user : null;

/** An order whose driver is gone: one the buyer had chosen goes on with a price from the supplier. */
const goOn = (tx: Tx, order: Order) => (order.way === "buyer_driver" ? tx.order.update({ where: { id: order.id }, data: { way: "supplier_priced" } }) : null);

/** A driver is dropped or gives the load back before pickup. There is no board any more: the load ends. */
export async function releaseLoad(loadId: string, by: "supplier_dropped" | "buyer_dropped" | "driver_cancelled", actorId: string) {
  return withLoad(loadId, async (tx, load, order) => {
    if (load.status !== "assigned") throw loadChanged();
    await endLoad(tx, load, "cancelled", { actorId, kind: by });
    await goOn(tx, order);
    return driverToTell(tx, load);
  });
}

/** An admin ends a stuck load, and the order follows: delivered, or back with the supplier. */
export async function correctLoad(loadId: string, status: "delivered" | "cancelled", reason: string, actorId: string) {
  return withLoad(loadId, async (tx, load, order) => {
    if (status === "delivered" && !load.driverId) throw loadChanged();
    if (status === "delivered") await tx.order.update({ where: { id: order.id }, data: { status: "delivered" } });
    else if (load.status === "picked_up") await tx.order.update({ where: { id: order.id }, data: { status: "confirmed" } });
    await endLoad(tx, load, status, { actorId, note: reason, kind: "admin_changed" });
    if (status === "cancelled") await goOn(tx, order);
    return status === "cancelled" ? driverToTell(tx, load) : null;
  });
}

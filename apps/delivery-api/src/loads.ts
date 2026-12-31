// The load board's steps. A load is in the delivery database (`stroyporter`), its order in StroyBazaar's (`prisma`), so a
// step holds a transaction in each: it locks the order, then the load, then (when a driver is chosen) the driver, and
// reads what it decides on after the lock, so two people acting at once get one clear result. The load is saved
// first and the order right after; settle() finishes a step that was cut off between the two.
import { randomUUID } from "node:crypto";
import { prisma, type Prisma } from "@stroybazaar/db";
import { stroyporter, type Driver, type DriverRating, type Load, type LoadEventKind, type LoadRequest, type Prisma as Stroyporter, type RaterKind } from "@stroybazaar/delivery-db";
import { conflict, lockOrder, notFound, type LockedOrder } from "@stroybazaar/server";
import { ARRIVAL_GAP_HOURS, arrivalsClash, isLate, LOAD_EXPIRES_HOURS, loadFit, RATING_DAYS } from "@stroybazaar/shared";
import type { Notify } from "./notices";

export type Tx = Stroyporter.TransactionClient;
const HOUR = 60 * 60 * 1000;

export const loadChanged = () => conflict("LOAD_CHANGED", "This load has changed meanwhile. Reload the page.");
export const driverBusy = () => conflict("DRIVER_BUSY", `The driver has another load within ${ARRIVAL_GAP_HOURS} hours of this one.`);

/** Loads ready before this have left the board. */
export const staleBefore = (now = new Date()) => new Date(now.getTime() - LOAD_EXPIRES_HOURS * HOUR);
export const isStale = (load: Pick<Load, "status" | "readyAt">, now = new Date()) => load.status === "open" && load.readyAt < staleBefore(now);

/** A clock a little behind, or a form open for a few minutes, still counts as now. */
const GRACE_MS = 10 * 60 * 1000;
/** Times before this have passed. */
export const pastBefore = (now = new Date()) => new Date(now.getTime() - GRACE_MS);

type Vehicle = { size: { maxKg: number }; capacityKg: number };
type Weight = { size: { maxKg: number }; weightKg: number };
export const fitOf = (load: Weight, driver: Vehicle) =>
  loadFit({ sizeMaxKg: load.size.maxKg, weightKg: load.weightKg }, { sizeMaxKg: driver.size.maxKg, capacityKg: driver.capacityKg });

/** Whether a driver who asked for the load can be chosen now: what was true when they asked may not be any more. */
export const canBeChosen = (load: Weight, request: Pick<LoadRequest, "status" | "arriveAt"> & { driver: Vehicle & Pick<Driver, "status"> }) =>
  request.status === "waiting" && request.driver.status === "approved" && request.arriveAt >= pastBefore() && fitOf(load, request.driver) === "ok";

// The two databases --------------------------------------------------------------------------------

const isDeadlock = (error: unknown) => {
  const { code, meta, message } = error as { code?: string; meta?: { code?: string }; message?: string };
  return code === "P2034" || meta?.code === "40P01" || /deadlock detected/i.test(message ?? "");
};

/**
 * Work on one order and its loads, in a transaction in each database. Run again when Postgres breaks a deadlock: two
 * suppliers' choices can touch the same requests. The order is always locked first, so the two databases can't
 * wait for each other.
 */
async function onOrder<T>(orderId: string, work: (tx: Tx, order: LockedOrder, shop: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await prisma.$transaction(
        async (shop) => {
          const order = await lockOrder(shop, orderId);
          return stroyporter.$transaction((tx) => work(tx, order, shop), { timeout: 10_000 });
        },
        { timeout: 15_000 },
      );
    } catch (error) {
      if (attempt >= 4 || !isDeadlock(error)) throw error;
    }
  }
}

const latestLoad = (tx: Tx, orderId: string) => tx.load.findFirst({ where: { orderId }, orderBy: { createdAt: "desc" } });

/** Makes the order say what its load says: which step it is at, and who has it. */
async function orderFollows(shop: Prisma.TransactionClient, order: LockedOrder, load: Load) {
  const before = order.delivery?.loadId === load.id ? order.delivery.status : null;
  const next =
    load.status === "picked_up" && order.status === "confirmed" ? "out_for_delivery"
    : load.status === "delivered" && (order.status === "confirmed" || order.status === "out_for_delivery") ? "delivered"
    // An admin took it back from the driver: the supplier delivers it again.
    : load.status === "cancelled" && before === "picked_up" && order.status === "out_for_delivery" ? "confirmed"
    : null;
  if (next) await shop.order.update({ where: { id: order.id }, data: { status: next } });
  const data = { loadId: load.id, status: load.status, loadBehind: false, endedById: null, endedAt: null };
  await shop.orderDelivery.upsert({ where: { orderId: order.id }, update: data, create: { orderId: order.id, ...data } });
}

/** The order has followed: forgets the mark, unless a later change set another. */
const caughtUp = (mark: string) => stroyporter.load.updateMany({ where: { orderBehind: mark }, data: { orderBehind: null } });

/** One step on an order's load. Whatever it did to the load, the order follows. */
export async function onLoadOf<T>(orderId: string, work: (tx: Tx, order: LockedOrder) => Promise<T>): Promise<T> {
  let mark: string | null = null;
  const result = await onOrder(orderId, async (tx, order, shop) => {
    mark = null;
    // Ended on StroyBazaar's side a moment ago: settle() ends the load first.
    if (order.delivery?.loadBehind) throw loadChanged();
    const value = await work(tx, order);
    const load = await latestLoad(tx, orderId);
    if (load && (load.id !== order.delivery?.loadId || load.status !== order.delivery.status)) {
      mark = randomUUID();
      await tx.load.update({ where: { id: load.id }, data: { orderBehind: mark } });
      await orderFollows(shop, order, load);
    }
    return value;
  });
  // The step is done; if this fails, settle() finds nothing left to do and clears it.
  if (mark) await caughtUp(mark).catch((error: unknown) => console.error(`load mark not cleared: ${error instanceof Error ? error.message : "error"}`));
  return result;
}

const lockLoad = async (tx: Tx, id: string) => {
  await tx.$queryRaw`SELECT 1 FROM "Load" WHERE "id" = ${id} FOR UPDATE`;
  return tx.load.findUnique({ where: { id } });
};

/** Works on an active load (open, assigned or picked up), locked with its order. 409 `LOAD_CHANGED` once it has ended. */
export async function withLoad<T>(loadId: string, work: (tx: Tx, load: Load, order: LockedOrder) => Promise<T>): Promise<T> {
  const found = await stroyporter.load.findUnique({ where: { id: loadId }, select: { orderId: true } });
  if (!found) throw notFound("Load");
  return onLoadOf(found.orderId, async (tx, order) => {
    const load = await lockLoad(tx, loadId);
    if (!load?.activeOrderId) throw loadChanged();
    return work(tx, load, order);
  });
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
 * Brings an order and its latest load together again. Doing it twice, or while a step runs, changes nothing more.
 * Returns the driver's account when this ended a load they hadn't picked up yet.
 */
async function settleOrder(orderId: string): Promise<string | null> {
  const { mark, driver } = await onOrder(orderId, async (tx, order, shop) => {
    const latest = await latestLoad(tx, orderId);
    const load = latest && (await lockLoad(tx, latest.id));
    if (!load) return { mark: null, driver: null };
    const { delivery } = order;
    // The order moved on without the driver: by a step on StroyBazaar's side, or before it had heard of the load.
    const ended = delivery?.loadBehind || (load.orderBehind && load.status === "open" && order.status !== "confirmed");
    if (!ended) {
      if (load.orderBehind) await orderFollows(shop, order, load);
      return { mark: load.orderBehind, driver: null };
    }
    let driver: string | null = null;
    if (load.activeOrderId) {
      const status = load.status === "picked_up" && order.status === "confirmed_receipt" ? "delivered" : "cancelled";
      await endLoad(tx, load, status, { actorId: delivery?.endedById ?? null, at: delivery?.endedAt ?? undefined });
      if (status === "cancelled") driver = await driverToTell(tx, load);
    }
    const { status } = await tx.load.findUniqueOrThrow({ where: { id: load.id } });
    const data = { loadId: load.id, status, loadBehind: false };
    await shop.orderDelivery.upsert({ where: { orderId }, update: data, create: { orderId, ...data } });
    return { mark: load.orderBehind, driver };
  });
  if (mark) await caughtUp(mark);
  return driver;
}

/**
 * Finishes what is half done: orders that ended their delivery themselves, and steps cut off between the two
 * databases. Runs before every request and with the upkeep; there is normally nothing to do.
 * Returns the accounts of drivers whose load this cancelled: each once, whoever else settles at the same time.
 */
export async function settle(): Promise<string[]> {
  const [ended, cutOff] = await Promise.all([
    prisma.orderDelivery.findMany({ where: { loadBehind: true }, select: { orderId: true }, take: 100 }),
    stroyporter.load.findMany({ where: { orderBehind: { not: null } }, select: { orderId: true }, take: 100 }),
  ]);
  const drivers: string[] = [];
  for (const orderId of new Set([...ended, ...cutOff].map((row) => row.orderId))) {
    try {
      const driver = await settleOrder(orderId);
      if (driver) drivers.push(driver);
    } catch (error) {
      console.error(`order ${orderId} not settled: ${error instanceof Error ? error.message : "error"}`);
    }
  }
  return drivers;
}

/** settle(), and an SMS to each driver whose load it cancelled. Nobody waits for the SMS. */
export async function settleAndTell(notify: Notify): Promise<void> {
  for (const driver of await settle()) void notify("load_cancelled", driver);
}

// Steps --------------------------------------------------------------------------------------------

/** Whether the driver has another load to pick up within 2 hours of `arriveAt`. Lock the driver first to rely on it. */
export async function isBusy(tx: Tx, driverId: string, arriveAt: Date, exceptLoadId: string) {
  const taken = await tx.load.findMany({
    where: { driverId, status: { in: ["assigned", "picked_up"] }, id: { not: exceptLoadId } },
    select: { arriveAt: true },
  });
  return taken.some((load) => load.arriveAt && arrivalsClash(load.arriveAt, arriveAt));
}

export async function chooseDriver(loadId: string, requestId: string, actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (load.status !== "open" || isStale(load)) throw loadChanged();
    const asked = await tx.loadRequest.findFirst({ where: { id: requestId, loadId }, select: { driverId: true } });
    if (!asked) throw loadChanged();
    await tx.$queryRaw`SELECT 1 FROM "Driver" WHERE "id" = ${asked.driverId} FOR UPDATE`;
    // Every request this choice may change, always in the same order: another supplier's choice at this moment can
    // touch some of the same ones, and then waits instead of deadlocking.
    await tx.$queryRaw`SELECT 1 FROM "LoadRequest" WHERE "status" = 'waiting' AND ("loadId" = ${loadId} OR "driverId" = ${asked.driverId}) ORDER BY "id" FOR UPDATE`;

    const request = await tx.loadRequest.findUniqueOrThrow({ where: { id: requestId }, include: { driver: { include: { size: true } } } });
    const size = await tx.vehicleSize.findUniqueOrThrow({ where: { id: load.sizeId } });
    // A choice of the same driver elsewhere may have withdrawn this request while we waited for the lock.
    if (await isBusy(tx, request.driverId, request.arriveAt, loadId)) throw driverBusy();
    if (!canBeChosen({ size, weightKg: load.weightKg }, request)) throw loadChanged();

    const now = new Date();
    await tx.load.update({ where: { id: loadId }, data: { status: "assigned", driverId: request.driverId, arriveAt: request.arriveAt, assignedAt: now } });
    await tx.loadRequest.update({ where: { id: requestId }, data: { status: "chosen" } });
    await tx.loadRequest.updateMany({ where: { loadId, status: "waiting" }, data: { status: "not_chosen" } });

    const others = await tx.loadRequest.findMany({ where: { driverId: request.driverId, status: "waiting" }, select: { id: true, arriveAt: true } });
    const clashing = others.filter((other) => arrivalsClash(other.arriveAt, request.arriveAt)).map((other) => other.id);
    if (clashing.length) await tx.loadRequest.updateMany({ where: { id: { in: clashing } }, data: { status: "withdrawn" } });
    await tx.loadEvent.create({ data: { loadId, kind: "chosen", driverId: request.driverId, actorId } });
    return request.driver.userId;
  });
}

/** Puts an assigned load back on the board: the supplier dropped the driver, or the driver cancelled. */
export async function reopenLoad(loadId: string, by: "supplier_dropped" | "driver_cancelled", actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (load.status !== "assigned" || !load.driverId) throw loadChanged();
    const { driverId } = load;
    await tx.load.update({ where: { id: loadId }, data: { status: "open", driverId: null, arriveAt: null, assignedAt: null } });
    await tx.loadRequest.updateMany({ where: { loadId, status: "not_chosen" }, data: { status: "waiting" } });
    await tx.loadRequest.updateMany({ where: { loadId, driverId }, data: { status: by === "supplier_dropped" ? "not_chosen" : "withdrawn" } });
    await tx.loadEvent.create({ data: { loadId, kind: by, driverId, actorId } });
    return (await tx.driver.findUniqueOrThrow({ where: { id: driverId } })).userId;
  });
}

export async function pickUp(loadId: string, actorId: string) {
  await withLoad(loadId, async (tx, load, order) => {
    if (load.status !== "assigned" || order.status !== "confirmed") throw loadChanged();
    const now = new Date();
    await tx.load.update({ where: { id: loadId }, data: { status: "picked_up", pickedUpAt: now } });
    const late = load.arriveAt !== null && isLate(load.arriveAt, now);
    await tx.loadEvent.create({ data: { loadId, kind: "picked_up", driverId: load.driverId, actorId, late } });
  });
}

export async function deliver(loadId: string, actorId: string) {
  await withLoad(loadId, async (tx, load, order) => {
    if (load.status !== "picked_up" || order.status !== "out_for_delivery") throw loadChanged();
    await endLoad(tx, load, "delivered", { actorId });
  });
}

/** The driver's account when a load ends without a delivery and they should be told; null otherwise. */
const driverToTell = async (tx: Tx, load: Load) =>
  load.driverId ? (await tx.driver.findUniqueOrThrow({ where: { id: load.driverId } })).userId : null;

/** The supplier takes a load off the board before it is picked up. */
export async function cancelLoad(loadId: string, actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (load.status === "picked_up") throw loadChanged();
    await endLoad(tx, load, "cancelled", { actorId });
    return driverToTell(tx, load);
  });
}

/** An admin ends a stuck load, and the order follows: delivered, or back with the supplier. */
export async function correctLoad(loadId: string, status: "delivered" | "cancelled", reason: string, actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (status === "delivered" && !load.driverId) throw loadChanged();
    await endLoad(tx, load, status, { actorId, note: reason, kind: "admin_changed" });
    return status === "cancelled" ? driverToTell(tx, load) : null;
  });
}

// Ratings ------------------------------------------------------------------------------------------

export const canRate = (load: Pick<Load, "status" | "deliveredAt">, rated: boolean, now = new Date()) =>
  !rated && load.status === "delivered" && load.deliveredAt !== null && now.getTime() - load.deliveredAt.getTime() <= RATING_DAYS * 24 * HOUR;

export async function rateDriver(load: Load & { ratings: DriverRating[] }, by: RaterKind, input: { stars: number; comment?: string }) {
  const alreadyRated = () => conflict("ALREADY_RATED", "You have already rated this driver.");
  if (load.ratings.some((rating) => rating.by === by)) throw alreadyRated();
  if (!load.driverId || !canRate(load, false)) throw conflict("NOT_RATEABLE", `A driver can be rated within ${RATING_DAYS} days after the delivery.`);
  try {
    await stroyporter.driverRating.create({ data: { loadId: load.id, driverId: load.driverId, by, stars: input.stars, comment: input.comment || null } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw alreadyRated();
    throw error;
  }
}

const oneDecimal = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

/** Ratings and history of several drivers; `supplierId` also counts past deliveries for that supplier. */
export async function historyOf(driverIds: string[], supplierId?: string) {
  const where = { driverId: { in: driverIds } };
  const [ratings, delivered, forSupplier, cancelled, late] = await Promise.all([
    stroyporter.driverRating.groupBy({ by: ["driverId"], where, _avg: { stars: true }, _count: true }),
    stroyporter.load.groupBy({ by: ["driverId"], where: { ...where, status: "delivered" }, _count: true }),
    supplierId ? stroyporter.load.groupBy({ by: ["driverId"], where: { ...where, status: "delivered", supplierId }, _count: true }) : [],
    stroyporter.loadEvent.groupBy({ by: ["driverId"], where: { ...where, kind: "driver_cancelled" }, _count: true }),
    stroyporter.loadEvent.groupBy({ by: ["driverId"], where: { ...where, kind: "picked_up", late: true }, _count: true }),
  ]);
  const count = (rows: { driverId: string | null; _count: number }[], id: string) => rows.find((row) => row.driverId === id)?._count ?? 0;
  return (id: string) => ({
    rating: oneDecimal(ratings.find((row) => row.driverId === id)?._avg.stars ?? null),
    ratingCount: count(ratings, id),
    delivered: count(delivered, id),
    deliveredForYou: count(forSupplier, id),
    cancelled: count(cancelled, id),
    late: count(late, id),
  });
}

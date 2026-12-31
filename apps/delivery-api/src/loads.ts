// The load board's steps. Each one locks the order, then the load, then (when a driver is chosen) the driver,
// and reads what it decides on after the lock, so two people acting at once get one clear result.
import { prisma, type Driver, type DriverRating, type Load, type LoadRequest, type Order, type RaterKind, Prisma } from "@stroybazaar/db";
import { conflict, dayOf, endLoad, lockOrderAndLoad, notFound, unitNameInclude, unprocessable } from "@stroybazaar/server";
import { ARRIVAL_GAP_HOURS, arrivalsClash, isLate, LOAD_EXPIRES_HOURS, loadFit, RATING_DAYS, tajikToday } from "@stroybazaar/shared";

export type Tx = Prisma.TransactionClient;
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

type Checks = Pick<Driver, "status" | "vehicleStatus" | "vehicleValidUntil">;
/** A passed test runs out after the certificate's last day. */
export const vehicleStatusOf = (driver: Checks) =>
  driver.vehicleStatus === "passed" && !(driver.vehicleValidUntil && dayOf(driver.vehicleValidUntil) >= tajikToday()) ? ("expired" as const) : driver.vehicleStatus;
/** Both checks done, by admins: the driver's and the vehicle's. Only then loads are shown and can be taken. */
export const canTakeLoads = (driver: Checks) => driver.status === "approved" && vehicleStatusOf(driver) === "passed";

/** Whether a driver who asked for the load can be chosen now: what was true when they asked may not be any more. */
export const canBeChosen = (load: Weight, request: Pick<LoadRequest, "status" | "arriveAt"> & { driver: Vehicle & Checks }) =>
  request.status === "waiting" && canTakeLoads(request.driver) && request.arriveAt >= pastBefore() && fitOf(load, request.driver) === "ok";

export const goodsInclude = {
  size: true,
  order: { include: { lines: { include: { product: { include: unitNameInclude } } } } },
} satisfies Prisma.LoadInclude;

const isDeadlock = (error: unknown) => {
  const { code, meta, message } = error as { code?: string; meta?: { code?: string }; message?: string };
  return code === "P2034" || meta?.code === "40P01" || /deadlock detected/i.test(message ?? "");
};

/** A transaction run again when Postgres breaks a deadlock: two suppliers' choices can touch the same requests. */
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

    const request = await tx.loadRequest.findUniqueOrThrow({ where: { id: requestId }, include: { driver: { include: { user: true, size: true } } } });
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
    return request.driver.user;
  });
}

/** Puts an assigned load back on the board: whoever chose the driver dropped them, or the driver cancelled. */
export async function reopenLoad(loadId: string, by: "supplier_dropped" | "buyer_dropped" | "driver_cancelled", actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (load.status !== "assigned" || !load.driverId) throw loadChanged();
    const { driverId } = load;
    await tx.load.update({ where: { id: loadId }, data: { status: "open", driverId: null, arriveAt: null, assignedAt: null } });
    await tx.loadRequest.updateMany({ where: { loadId, status: "not_chosen" }, data: { status: "waiting" } });
    await tx.loadRequest.updateMany({ where: { loadId, driverId }, data: { status: by === "driver_cancelled" ? "withdrawn" : "not_chosen" } });
    await tx.loadEvent.create({ data: { loadId, kind: by, driverId, actorId } });
    return tx.driver.findUniqueOrThrow({ where: { id: driverId }, include: { user: true } });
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

/** Whoever posted a load takes it off the board before it is picked up. */
export async function cancelLoad(loadId: string, actorId: string) {
  return withLoad(loadId, async (tx, load) => {
    if (load.status === "picked_up") throw loadChanged();
    await endLoad(tx, load, "cancelled", { actorId });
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
    return status === "cancelled" ? driverToTell(tx, load) : null;
  });
}

export const otherWay = () => conflict("OTHER_WAY", "This order reaches the buyer another way.");
export const notConfirmed = () => conflict("ORDER_NOT_CONFIRMED", "Only an accepted order that hasn't left yet can go on the load board.");

type NewLoad = { sizeId: string; weightKg: number; pickupAddress: string; pickupArea: string; dropoffArea: string; readyAt: Date; note: string | null };

/** Puts an accepted order on the board, for whoever arranges its transport. `check` sees the order after the lock. */
export async function postLoad(own: Pick<Order, "id" | "city">, by: RaterKind, input: NewLoad | ((tx: Tx) => Promise<NewLoad>), actorId: string, check?: (order: Order) => void) {
  return inTransaction(async (tx) => {
    const { order, load } = await lockOrderAndLoad(tx, own.id);
    if (order.way !== (by === "buyer" ? "buyer_driver" : "supplier")) throw otherWay();
    if (order.status !== "confirmed") throw notConfirmed();
    if (load && !isStale(load)) throw conflict("LOAD_EXISTS", "This order is already on the load board.");
    check?.(order);
    const { sizeId, ...rest } = typeof input === "function" ? await input(tx) : input;
    const price = await tx.deliveryPrice.findFirst({ where: { sizeId, city: order.city, size: { active: true } }, include: { size: true } });
    if (!price) throw unprocessable("NOT_OFFERED", "This vehicle size isn't offered in the order's city.");
    if (rest.weightKg > price.size.maxKg) throw unprocessable("TOO_HEAVY", "This vehicle can't take that much. Choose a bigger one.", { maxKg: price.size.maxKg });
    if (load) await endLoad(tx, load, "expired", { actorId: null });
    // A driver of the supplier's own makes way.
    if (order.ownDriver) await tx.order.update({ where: { id: order.id }, data: { ownDriver: Prisma.DbNull } });
    const created = await tx.load.create({
      data: {
        ...rest, sizeId, orderId: order.id, activeOrderId: order.id, supplierId: order.supplierId, city: order.city, price: price.amount, arrangedBy: by,
        events: { create: { kind: "posted", actorId } },
      },
    });
    return created.id;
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
    await prisma.driverRating.create({ data: { loadId: load.id, driverId: load.driverId, by, stars: input.stars, comment: input.comment || null } });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw alreadyRated();
    throw error;
  }
}

const oneDecimal = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

/** Ratings and history of several drivers; `forYou` also counts past deliveries for that supplier or buyer. */
export async function historyOf(driverIds: string[], forYou?: Prisma.LoadWhereInput) {
  const where = { driverId: { in: driverIds } };
  const [ratings, delivered, forSupplier, cancelled, late] = await Promise.all([
    prisma.driverRating.groupBy({ by: ["driverId"], where, _avg: { stars: true }, _count: true }),
    prisma.load.groupBy({ by: ["driverId"], where: { ...where, status: "delivered" }, _count: true }),
    forYou ? prisma.load.groupBy({ by: ["driverId"], where: { ...forYou, ...where, status: "delivered" }, _count: true }) : [],
    prisma.loadEvent.groupBy({ by: ["driverId"], where: { ...where, kind: "driver_cancelled" }, _count: true }),
    prisma.loadEvent.groupBy({ by: ["driverId"], where: { ...where, kind: "picked_up", late: true }, _count: true }),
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

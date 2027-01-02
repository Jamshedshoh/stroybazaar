// Whose order it is, changing what is kept of it, and what its buyer and supplier see.
import { Prisma, prisma } from "@stroybazaar/db";
import { canTrack, conflict, isTracked, notFound, unprocessable } from "@stroybazaar/server";
import { arrivalOf } from "./arrival";
import { positionOf, roadArrival } from "./positions";

export const orderInclude = {
  tracking: true,
  position: true,
  supplier: { select: { trackDeliveries: true } },
  driver: { select: { phone: true } },
} satisfies Prisma.OrderInclude;
export type Row = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const DAY_MS = 24 * 60 * 60_000;
const ON_THE_WAY = "out_for_delivery" as const;

/**
 * The order each of these drivers delivers next: of the ones on the way, tracked or not and whoever's they are, the one the
 * driver chose last, else the one picked up first.
 */
export async function nextOrders(phones: string[]): Promise<Map<string, string>> {
  const rows = await prisma.order.findMany({
    where: { status: ON_THE_WAY, driver: { phone: { in: phones } } },
    select: { id: true, goodsPickedUpAt: true, driver: { select: { phone: true } }, tracking: { select: { nextAt: true } } },
  });
  const rank = (row: (typeof rows)[number]) => [-(row.tracking?.nextAt?.getTime() ?? 0), row.goodsPickedUpAt?.getTime() ?? 0] as const;
  rows.sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1] || (a.id < b.id ? -1 : 1));
  const next = new Map<string, string>();
  for (const { id, driver } of rows) if (driver && !next.has(driver.phone)) next.set(driver.phone, id);
  return next;
}
export const phonesOf = (rows: Row[]) => [...new Set(rows.flatMap((row) => (row.driver ? [row.driver.phone] : [])))];

/** Whether an order on the way is its driver's next one; null when nobody from the supplier's list has it. */
export const turnOf = (row: Row, next: Map<string, string>) =>
  row.status === ON_THE_WAY && row.driver ? (next.get(row.driver.phone) === row.id ? ("next" as const) : ("other_first" as const)) : null;

const stepOf = ({ status }: Row) =>
  status === ON_THE_WAY ? ("on_the_way" as const) : status === "delivered" || status === "confirmed_receipt" ? ("delivered" as const) : ("preparing" as const);

/** Where the buyer marked the delivery place. */
export const placeOf = (tracking: Row["tracking"]) => (tracking?.placeLat != null && tracking.placeLng != null ? { lat: tracking.placeLat, lng: tracking.placeLng } : null);

/** The time everyone is told: from the road while the truck comes here and its position is fresh, otherwise what was said. */
export const arrivalShown = ({ position, tracking }: Row, isNext: boolean, now: Date) => roadArrival(isNext ? position : null, now) ?? arrivalOf(tracking?.arriveAt ?? null, tracking?.arriveBy ?? null, now);

/** What the buyer and the supplier see of these orders. Nothing but the step while an order isn't tracked. */
export async function viewsOf(rows: Row[], now = new Date()) {
  const next = await nextOrders(phonesOf(rows));
  return rows.map((row) => {
    const on = isTracked(row) && row.status !== "cancelled";
    const step = stepOf(row);
    const turn = on ? turnOf(row, next) : null;
    // Only the one the driver is coming to: nobody sees the truck at someone else's address.
    const position = turn === "next" ? row.position : null;
    return {
      canTrack: canTrack(row),
      on,
      step,
      pickedUpAt: (on && row.goodsPickedUpAt?.toISOString()) || null,
      deliveredAt: (on && row.goodsDeliveredAt?.toISOString()) || null,
      turn,
      arrival: on && step !== "delivered" ? arrivalShown(row, turn === "next", now) : null,
      position: positionOf(position, now),
      place: on && step !== "delivered" ? placeOf(row.tracking) : null,
    };
  });
}

export async function viewOf(where: Prisma.OrderWhereInput) {
  const row = await prisma.order.findFirst({ where, include: orderInclude });
  if (!row) throw notFound("Order");
  return (await viewsOf([row]))[0]!;
}

/** Changes what is kept of an order that isn't over. `data` looks at the order under its lock, so nobody moves it meanwhile. */
export async function changeTracking(where: Prisma.OrderWhereInput, data: (row: Row) => Omit<Prisma.TrackingUncheckedCreateInput, "orderId">, after?: (tx: Prisma.TransactionClient, row: Row) => Promise<unknown>): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const found = await tx.order.findFirst({ where, select: { id: true } });
    if (!found) throw notFound("Order");
    // Not FOR UPDATE: that would also wait for notices.ts adding a Tracking row, which may be waiting for this one.
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${found.id} FOR NO KEY UPDATE`;
    // Again, under the lock: given to another driver meanwhile, it is no longer theirs.
    const row = await tx.order.findFirst({ where: { AND: [where, { id: found.id }] }, include: orderInclude });
    if (!row) throw notFound("Order");
    if (["delivered", "confirmed_receipt", "cancelled"].includes(row.status)) throw conflict("ORDER_OVER", "This order has been delivered or cancelled.");
    const change = data(row);
    await tx.tracking.upsert({ where: { orderId: row.id }, create: { ...change, orderId: row.id }, update: change });
    await after?.(tx, row);
  });
}

/** When the goods should arrive, said by the driver or the supplier; null takes it back. */
export function setArrival(where: Prisma.OrderWhereInput, at: string | null, by: "driver" | "supplier"): Promise<void> {
  const time = at === null ? null : new Date(at);
  const ahead = time ? time.getTime() - Date.now() : 0;
  // A minute of grace: "now" is a fair answer, and clocks differ.
  if (ahead < -60_000 || ahead > 14 * DAY_MS) throw unprocessable("BAD_TIME", "Choose a time from now on, within 14 days.");
  return changeTracking(where, (row) => {
    if (!isTracked(row)) throw conflict("NOT_TRACKED", "Tracking is off for this order.");
    return { arriveAt: time, arriveBy: time && by };
  });
}

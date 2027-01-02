// Where the truck is: kept for the order its driver delivers next, seen by its buyer and supplier, and never written to a log.
import { Prisma, prisma, type Position } from "@stroybazaar/db";
import { isTracked } from "@stroybazaar/server";
import { roundUp } from "./arrival";
import { nextOrders, orderInclude } from "./orders";
import { roadMinutes, type Point } from "./road";

const MINUTE = 60_000;
/** Until then a position is where the truck is; after it, where it was last seen. */
const FRESH_MS = 5 * MINUTE;
const SHOWN_MS = 30 * MINUTE;
const MAX_ACCURACY_M = 500;

export const positionOf = (row: Position | null, now: Date) => {
  const age = row ? now.getTime() - row.at.getTime() : Infinity;
  return row && age <= SHOWN_MS ? { lat: row.lat, lng: row.lng, at: row.at.toISOString(), old: age > FRESH_MS } : null;
};

/** The time from the road, while the position it came from is fresh. */
export function roadArrival(row: Position | null, now: Date) {
  if (!row?.roadArriveAt || !row.roadCheckedAt || now.getTime() - Math.min(row.at.getTime(), row.roadCheckedAt.getTime()) > FRESH_MS) return null;
  return { at: roundUp(new Date(Math.max(row.roadArriveAt.getTime(), now.getTime()))).toISOString(), by: "road" as const, late: false };
}

/** Keeps where the driver with this phone is, and answers whether anyone waits to see it. */
export async function savePosition(phone: string, { lat, lng, accuracy, secondsAgo }: Point & { accuracy: number; secondsAgo: number }, now = new Date()): Promise<boolean> {
  const orderId = (await nextOrders([phone])).get(phone);
  if (!orderId) return false;
  const at = new Date(now.getTime() - secondsAgo * 1000);
  const saved = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${orderId} FOR NO KEY UPDATE`;
    // Read under the lock: delivered or given to someone else meanwhile, no position comes back.
    const row = await tx.order.findFirst({ where: { id: orderId, status: "out_for_delivery", driver: { phone } }, include: orderInclude });
    if (!row || !isTracked(row)) return null;
    if (now.getTime() - at.getTime() <= FRESH_MS && accuracy <= MAX_ACCURACY_M && (!row.position || row.position.at < at)) {
      await tx.position.upsert({ where: { orderId }, create: { orderId, lat, lng, at }, update: { lat, lng, at } });
    }
    return row;
  });
  // Asked again after saving: the driver may have chosen another order meanwhile, and then this one's buyer mustn't keep it.
  const still = (await nextOrders([phone])).get(phone);
  await prisma.position.deleteMany({ where: { order: { driver: { phone } }, ...(still && { orderId: { not: still } }) } });
  if (!saved) return false;
  if (still === orderId) await updateRoad(orderId, now);
  return true;
}

/** Works the arrival time out again, at most once a minute for an order. */
async function updateRoad(orderId: string, now: Date) {
  const row = await prisma.position.findUnique({ where: { orderId }, include: { order: { select: { tracking: { select: { placeLat: true, placeLng: true } } } } } });
  const { placeLat, placeLng } = row?.order.tracking ?? {};
  if (!row || placeLat == null || placeLng == null || now.getTime() - row.at.getTime() > FRESH_MS) return;
  // Claimed first, so that two positions at once ask once.
  const due = { orderId, OR: [{ roadCheckedAt: null }, { roadCheckedAt: { lt: new Date(now.getTime() - MINUTE + 1000) } }] };
  if ((await prisma.position.updateMany({ where: due, data: { roadCheckedAt: now } })).count === 0) return;
  const minutes = await roadMinutes(row, { lat: placeLat, lng: placeLng });
  // Only for the place it was asked for.
  await prisma.position.updateMany({ where: { orderId, order: { tracking: { placeLat, placeLng } } }, data: { roadArriveAt: minutes === null ? null : new Date(now.getTime() + minutes * MINUTE) } });
}

/** The place has moved: the time to the old one no longer counts. */
export const forgetRoad = (tx: Prisma.TransactionClient, orderId: string) => tx.position.updateMany({ where: { orderId }, data: { roadArriveAt: null, roadCheckedAt: null } });

/** Positions nobody may see any more but that nobody deleted, such as a phone that went silent. */
export const dropLeftovers = (now = new Date()) =>
  prisma.position.deleteMany({
    where: {
      OR: [
        { at: { lt: new Date(now.getTime() - SHOWN_MS) } },
        { order: { status: { not: "out_for_delivery" } } },
        { order: { ownDriverId: null } },
        { order: { tracking: { chosen: false } } },
        { order: { supplier: { trackDeliveries: false }, OR: [{ tracking: null }, { tracking: { chosen: null } }] } },
      ],
    },
  });

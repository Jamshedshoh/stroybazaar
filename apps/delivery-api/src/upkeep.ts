import { prisma } from "@stroybazaar/db";
import { ApiError, endLoad } from "@stroybazaar/server";
import { isStale, staleBefore, withLoad } from "./loads";
import type { Notify } from "./notices";

/** Takes loads off the board 24 hours after they were ready. Returns how many. */
export async function expireLoads(now = new Date()): Promise<number> {
  const stale = await prisma.load.findMany({ where: { status: "open", readyAt: { lt: staleBefore(now) } }, select: { id: true } });
  let expired = 0;
  for (const { id } of stale) {
    try {
      expired += await withLoad(id, async (tx, load) => {
        if (!isStale(load, now)) return 0;
        await endLoad(tx, load, "expired", { actorId: null, at: now });
        return 1;
      });
    } catch (error) {
      // Ended by someone else meanwhile.
      if (!(error instanceof ApiError)) throw error;
    }
  }
  return expired;
}

/** Texts the drivers whose load a buyer's receipt cancelled. Each load is taken off the list first, so nobody hears twice. */
export async function tellDrivers(notify: Notify): Promise<void> {
  const loads = await prisma.$queryRaw<{ driverId: string }[]>`UPDATE "Load" SET "tellDriver" = false WHERE "tellDriver" RETURNING "driverId"`;
  if (loads.length === 0) return;
  const drivers = await prisma.driver.findMany({ where: { id: { in: loads.map((load) => load.driverId) } }, include: { user: true } });
  await Promise.all(drivers.map((driver) => notify("load_cancelled", driver.user)));
}

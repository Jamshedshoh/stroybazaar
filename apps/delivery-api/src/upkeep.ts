import { prisma } from "@stroybazaar/db";
import type { Notify } from "./notices";

/** Texts the drivers whose load a buyer's receipt cancelled. Each load is taken off the list first, so nobody hears twice. */
export async function tellDrivers(notify: Notify): Promise<void> {
  const loads = await prisma.$queryRaw<{ driverId: string }[]>`UPDATE "Load" SET "tellDriver" = false WHERE "tellDriver" RETURNING "driverId"`;
  if (loads.length === 0) return;
  const drivers = await prisma.driver.findMany({ where: { id: { in: loads.map((load) => load.driverId) } }, include: { user: true } });
  await Promise.all(drivers.map((driver) => notify("load_cancelled", driver.user.phone)));
}

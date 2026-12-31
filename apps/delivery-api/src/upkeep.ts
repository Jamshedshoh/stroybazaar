import { stroyporter } from "@stroybazaar/delivery-db";
import { ApiError } from "@stroybazaar/server";
import { endLoad, isStale, staleBefore, withLoad } from "./loads";

/** Takes loads off the board 24 hours after they were ready. Returns how many. */
export async function expireLoads(now = new Date()): Promise<number> {
  const stale = await stroyporter.load.findMany({ where: { status: "open", readyAt: { lt: staleBefore(now) } }, select: { id: true } });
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

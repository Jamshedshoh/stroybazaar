import type { ArrivalBy } from "@stroybazaar/db";

const STEP_MS = 5 * 60_000;
export const roundUp = (date: Date) => new Date(Math.ceil(date.getTime() / STEP_MS) * STEP_MS);

/** When the goods should arrive, as buyers see it: rounded up to 5 minutes, and `late` once that has passed. */
export function arrivalOf(at: Date | null, by: ArrivalBy | null, now: Date) {
  if (!at || !by) return null;
  const shown = roundUp(at);
  return { at: shown.toISOString(), by, late: shown < now };
}

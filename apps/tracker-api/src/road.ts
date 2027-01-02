// The drive between two points, from our own route service (OSRM). Never in the way: slow, missing or wrong, there is just no time.
export type Point = { lat: number; lng: number };

/** Loaded trucks are slower than OSRM's cars. To be adjusted after the first real deliveries. */
const TRUCK = 1.3;
const MAX_MINUTES = 24 * 60;

export async function roadMinutes(from: Point, to: Point): Promise<number | null> {
  const root = process.env.OSRM_URL?.trim().replace(/\/+$/, "");
  if (!root) return null;
  try {
    const res = await fetch(`${root}/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`, { signal: AbortSignal.timeout(1000) });
    const { code, routes } = (await res.json()) as { code?: unknown; routes?: { duration?: unknown }[] };
    const seconds = code === "Ok" ? routes?.[0]?.duration : undefined;
    const minutes = typeof seconds === "number" && seconds >= 0 ? (seconds / 60) * TRUCK : NaN;
    return minutes <= MAX_MINUTES ? minutes : null;
  } catch {
    return null;
  }
}

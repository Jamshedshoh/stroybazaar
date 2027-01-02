// When the position is shared, and how often it is sent. No phone needed here, so it can be tested.
import type { TrackerApi } from '@stroybazaar/api-client';

/** What the driver said: not asked yet, yes, or no. */
export type Agreed = boolean | null;

/** Only while the driver agreed and someone waits to see it: their next order is on the way and followed. */
export const shouldShare = (agreed: Agreed, orders: readonly Pick<TrackerApi['DriverTracking'], 'on' | 'isNext'>[]) => agreed === true && orders.some((order) => order.on && order.isNext);

export type Fix = { lat: number; lng: number; accuracy: number; /** The phone's clock, in milliseconds. */ time: number };

const MOVING_MS = 15_000;
const STANDING_MS = 60_000;
const MOVED_M = 30;

const RAD = Math.PI / 180;
/** Metres between two points close to each other. */
export const metres = (a: Pick<Fix, 'lat' | 'lng'>, b: Pick<Fix, 'lat' | 'lng'>) =>
  Math.hypot((b.lat - a.lat) * RAD, (b.lng - a.lng) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD)) * 6_371_000;

/** The newest fix, when it is time to send one: every 15 seconds while moving, every minute while standing. */
export function nextToSend(fixes: readonly Fix[], sent: { fix: Fix; at: number } | null, now: number): Fix | null {
  const newest = fixes.reduce<Fix | null>((best, fix) => (!best || fix.time > best.time ? fix : best), null);
  if (!newest || !sent) return newest;
  const waited = now - sent.at;
  // A second of slack: phones don't keep time to the millisecond.
  return waited >= STANDING_MS - 1000 || (waited >= MOVING_MS - 1000 && metres(sent.fix, newest) >= MOVED_M) ? newest : null;
}

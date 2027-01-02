// Sends where the driver is, from the phone's location service. Runs also while the phone is locked.
import { ApiError, tracker } from '@/api/client';
import { nextToSend, type Fix } from './rules';

/** The server takes nothing older. */
const TOO_OLD_MS = 5 * 60_000;

let last: { fix: Fix; at: number } | null = null;
let sending: Promise<unknown> | null = null;
/** How far the phone's clock is ahead of the satellites' (or behind): the smallest difference seen since sharing started. */
let ahead = Infinity;
let seen = 0;

/** The next fix goes out at once: another order is next, or sharing starts again. */
export function sendSoon() {
  last = null;
  ahead = Infinity;
  seen = 0;
}

/** When nothing is on its way out any more. */
export const sent = async () => void (await sending);

/** Sends the newest fix when it is time. Answers whether to go on: false when nobody waits to see it, or the login ended. */
export async function sendFixes(fixes: readonly Fix[], now = Date.now()): Promise<boolean> {
  for (const fix of fixes) ahead = Math.min(ahead, now - fix.time);
  seen += fixes.length;
  const fix = nextToSend(fixes, last, now);
  if (!fix || sending) return true;
  // A wrong clock makes every fix look old, or from the future. A single old one may really be old: the next will tell.
  const wrong = ahead < 0 || ahead > TOO_OLD_MS;
  if (ahead > TOO_OLD_MS && seen < 2) return true;
  const age = now - fix.time - (wrong ? ahead : 0);
  const request = tracker.sendPosition({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, secondsAgo: age / 1000 });
  sending = request.catch(() => undefined);
  try {
    const { share } = await request;
    last = { fix, at: now };
    return share;
  } catch (error) {
    // No connection, or the server is busy: the next fix is newer and goes instead. Signed out or not their number: stop.
    return !(error instanceof ApiError && (error.status === 401 || error.status === 403));
  } finally {
    sending = null;
  }
}

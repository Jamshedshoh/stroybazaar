// Sends where the driver is, from the phone's location service. Runs also while the phone is locked.
import { ApiError, tracker } from '@/api/client';
import { nextToSend, type Fix } from './rules';

let sent: { fix: Fix; at: number } | null = null;
let sending = false;

/** The next fix goes out at once: another order is next, or sharing starts again. */
export const sendSoon = () => void (sent = null);

/** Sends the newest fix when it is time. Answers whether to go on: false when nobody waits to see it, or the login ended. */
export async function sendFixes(fixes: readonly Fix[], now = Date.now()): Promise<boolean> {
  const fix = nextToSend(fixes, sent, now);
  if (!fix || sending) return true;
  sending = true;
  try {
    const { share } = await tracker.sendPosition({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, secondsAgo: Math.max(0, (now - fix.time) / 1000) });
    sent = { fix, at: now };
    return share;
  } catch (error) {
    // No connection, or the server is busy: the next fix is newer and goes instead. Signed out or not their number: stop.
    return !(error instanceof ApiError && (error.status === 401 || error.status === 403));
  } finally {
    sending = false;
  }
}

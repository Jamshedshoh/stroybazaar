import { createAlif } from "./client";
import type { Gateway } from "./gateway";
import { createStandIn } from "./stand-in";

export * from "./gateway";
export { createAlif };

export const callbackUrlOf = (publicUrl: string) => `${publicUrl}/v1/alif/callback`;
const LIVE = "https://web.alif.tj";
const TEST = "https://test-web.alif.tj";

/**
 * Alif with the terminal in ALIF_TERMINAL_ID and ALIF_TERMINAL_PASSWORD (at ALIF_URL, its test address when left out),
 * or the stand-in without them. In production only the real address counts: with the test one, or the stand-in,
 * anybody could pay with play money. Null: nothing can be paid.
 */
export function readGateway(env: Record<string, string | undefined>, publicUrl: string): Gateway | null {
  const [terminalId, password] = [env.ALIF_TERMINAL_ID?.trim(), env.ALIF_TERMINAL_PASSWORD?.trim()];
  const url = env.ALIF_URL?.trim().replace(/\/+$/, "") || TEST;
  const live = env.NODE_ENV === "production";
  if (live && !(terminalId && password && url === LIVE)) {
    console.warn(`Payments are off: they need ALIF_TERMINAL_ID, ALIF_TERMINAL_PASSWORD and ALIF_URL=${LIVE}.`);
    return null;
  }
  if (terminalId && password) return createAlif({ url, terminalId, password, callbackUrl: callbackUrlOf(publicUrl) });
  return createStandIn(publicUrl);
}

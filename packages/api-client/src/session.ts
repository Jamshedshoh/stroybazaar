import { ApiRequestError, createAuthClient, unwrap } from "./index";

/** Clients renew a sign-in once its token is more than a day old. */
export const RENEW_AFTER_SECONDS = 24 * 60 * 60;

/**
 * Seconds since the token was issued, read from its payload without checking the signature (the
 * APIs check it). Unreadable tokens count as fresh and are left for the API to refuse.
 */
export function tokenAge(token: string): number {
  try {
    const payload = token.split(".")[1];
    if (!payload) return 0;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const { iat } = JSON.parse(atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="))) as { iat?: unknown };
    return typeof iat === "number" ? Math.max(0, Math.floor(Date.now() / 1000) - iat) : 0;
  } catch {
    return 0;
  }
}

export type Renewal = { status: "fresh" } | { status: "renewed"; token: string; expiresAt: string } | { status: "ended" };

/**
 * Renews a token over a day old with auth-api, so a sign-in in regular use never expires.
 * `ended`: the session was ended (logout, password change or reset) — drop it. Network trouble,
 * or no answer within `timeoutMs`, keeps the current token: a slow auth-api never holds up pages.
 */
export async function renewIfOld(token: string, authUrl: string, timeoutMs = 2000): Promise<Renewal> {
  if (tokenAge(token) < RENEW_AFTER_SECONDS) return { status: "fresh" };
  try {
    const session = await unwrap(createAuthClient(authUrl, token).POST("/auth/refresh", { signal: AbortSignal.timeout(timeoutMs) }));
    return { status: "renewed", token: session.token, expiresAt: session.expiresAt };
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) return { status: "ended" };
    return { status: "fresh" };
  }
}

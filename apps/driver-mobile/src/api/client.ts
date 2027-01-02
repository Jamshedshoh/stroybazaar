import type { Auth, DeliveryApi, TrackerApi } from '@stroybazaar/api-client';
import { deliveryErrorText, isCountryId, onHost, parseOnHost, trackingErrorText, type CountryId } from '@stroybazaar/shared';
import { translator } from '@/i18n';
import { useLocale } from '@/store/locale';
import { useSession } from '@/store/session';
import { devHost } from '@/api/host';

// EXPO_PUBLIC_* names must be written out: Expo puts their values in at build time.
const base = (url: string | undefined, local: string) => onHost((url ?? local).replace(/\/$/, ''), devHost);
export const AUTH_API_URL = base(process.env.EXPO_PUBLIC_AUTH_API_URL, 'http://localhost:4004/v1');
export const DELIVERY_API_URL = base(process.env.EXPO_PUBLIC_DELIVERY_API_URL, 'http://localhost:4009/v1');
export const TRACKER_API_URL = base(process.env.EXPO_PUBLIC_TRACKER_API_URL, 'http://localhost:4011/v1');
export const HELP_API_URL = base(process.env.EXPO_PUBLIC_HELP_API_URL, 'http://localhost:4006/v1');
export const WEBSITE_URL = process.env.EXPO_PUBLIC_WEBSITE_URL ? base(process.env.EXPO_PUBLIC_WEBSITE_URL, '') : null;

/** An error response from an API (`{ code, message, details }`), or 0 / NETWORK when it can't be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const TIMEOUT_MS = 15_000;

async function call<T>(root: string, path: string, { method = 'GET', body, signedIn = true, ms = TIMEOUT_MS }: { method?: string; body?: unknown; signedIn?: boolean; ms?: number } = {}): Promise<T> {
  const { token, signOut } = useSession.getState();
  const { locale } = useLocale.getState();
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': locale };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (signedIn && token) headers.Authorization = `Bearer ${token}`;
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(), ms);
  let status: number;
  let text: string;
  let ok: boolean;
  try {
    const response = await fetch(`${root}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: control.signal });
    ({ status, ok } = response);
    text = await response.text();
  } catch {
    throw new ApiError(0, 'NETWORK', translator(locale).t('offline.step'));
  } finally {
    clearTimeout(timer);
  }
  if (status === 204) return undefined as T;
  let data;
  try {
    data = parseOnHost(text, devHost);
  } catch {
    data = {};
  }
  if (ok) return data as T;
  // An expired or ended login: forget it, unless someone signed in again meanwhile. (Other 401s, such as a wrong current password, keep it.)
  if (status === 401 && data.code === 'UNAUTHORIZED' && signedIn && token && useSession.getState().token === token) signOut();
  const known = typeof data.code === 'string' ? (deliveryErrorText(data.code, locale) ?? trackingErrorText(data.code, locale)) : null;
  throw new ApiError(status, data.code ?? 'HTTP_ERROR', known ?? data.message ?? translator(locale).t('common.error'), data.details);
}

const order = (id: string) => `/driver/orders/${encodeURIComponent(id)}`;

/** The orders suppliers gave this driver (delivery-api). */
export const delivery = {
  me: () => call<DeliveryApi['DriverMe']>(DELIVERY_API_URL, '/driver/me'),
  orders: () => call<DeliveryApi['DriverOrderItem'][]>(DELIVERY_API_URL, '/driver/orders'),
  order: (id: string) => call<DeliveryApi['DriverOrder']>(DELIVERY_API_URL, order(id)),
  step: (id: string, step: 'picked-up' | 'delivered') => call<unknown>(DELIVERY_API_URL, `${order(id)}/${step}`, { method: 'POST', body: {} }),
};

/** What buyers can follow (tracker-api). Orders work without it, so nobody waits for it long. */
export const tracker = {
  orders: () => call<TrackerApi['DriverTracking'][]>(TRACKER_API_URL, '/driver/tracking', { ms: 5000 }),
  next: (orderId: string) => call<void>(TRACKER_API_URL, '/driver/next', { method: 'PUT', body: { orderId } }),
  setArrival: (id: string, at: string | null) => call<void>(TRACKER_API_URL, `${order(id)}/arrival`, { method: 'PUT', body: { at }, ms: 5000 }),
  roadTime: (id: string, from: { lat: number; lng: number }) => call<TrackerApi['RoadTime']>(TRACKER_API_URL, `${order(id)}/road-time`, { method: 'POST', body: from, ms: 5000 }),
  sendPosition: (position: TrackerApi['PositionInput']) => call<TrackerApi['Sharing']>(TRACKER_API_URL, '/driver/position', { method: 'POST', body: position, ms: 10_000 }),
  stopSharing: () => call<void>(TRACKER_API_URL, '/driver/position', { method: 'DELETE', ms: 5000 }),
};

/** Asks StroyBazaar to delete the account (help-api): staff do it. */
export const askToDelete = (text: string) => call<unknown>(HELP_API_URL, '/requests', { method: 'POST', body: { topic: 'account', text, source: 'app' } });

type Session = { token: string };
/** Which way a sign-in code went: by SMS to the phone (`to`, masked), or to the account's connected Telegram. */
export type CodeChannel = 'sms' | 'telegram';
/** The password was right and a code is needed too. `channel: null`: nothing was sent yet; the person chooses. */
export type CodeRequired = { codeRequired: true; challengeToken: string; expiresIn: number; to: string; channel: CodeChannel | null };
const open = <T>(path: string, body: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body, signedIn: false });
const mine = <T>(path: string, body?: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body });

/** Sign-up, sign-in by phone, and the password (auth-api, shared by every app). */
export const auth = {
  passwordLogin: (phone: string, password: string) => open<Session | CodeRequired>('/auth/password/login', { phone, password, app: 'driver' }),
  verifyLoginCode: (challengeToken: string, code: string) => open<Session>('/auth/password/login/verify', { challengeToken, code }),
  resendLoginCode: (challengeToken: string, channel?: CodeChannel) => open<{ to: string; channel: CodeChannel; sent: boolean }>('/auth/password/login/resend', { challengeToken, ...(channel && { channel }) }),
  requestSetupCode: (phone: string) => open<{ sent: boolean }>('/auth/otp/request', { phone, app: 'driver' }),
  verifySetupCode: (phone: string, code: string) => open<{ setupToken: string }>('/auth/otp/verify', { phone, code, app: 'driver' }),
  setPassword: (setupToken: string, password: string) => open<Session>('/auth/password/setup', { setupToken, password }),
  requestReset: (phone: string) => open<{ to: string }>('/auth/password/reset/request', { phone, app: 'driver' }),
  confirmReset: (phone: string, code: string, password: string) => open<Session>('/auth/password/reset/confirm', { phone, code, password, app: 'driver' }),
  /** `codeSent: false`: no code is asked for now, go straight to `signUp`. 409 PHONE_TAKEN. */
  requestSignUp: (phone: string) => open<{ codeSent: boolean }>('/auth/signup/request', { phone }),
  signUp: (input: { phone: string; password: string; name?: string; code?: string }) => open<Session>('/auth/signup/confirm', { ...input, app: 'driver' }),
  /** One code that proves the number is theirs: orders are shown only then. */
  sendProofCode: () => mine<unknown>('/auth/phone/code'),
  proveNumber: (code: string) => mine<unknown>('/auth/phone/verify', { code }),
  changePassword: (currentPassword: string, newPassword: string) => mine<Session>('/auth/password/change', { currentPassword, newPassword }),
  refresh: () => mine<Session>('/auth/refresh'),
  logout: () => mine<void>('/auth/logout'),
  countries: async (): Promise<CountryId[]> => (await call<Auth['SignInCountries']>(AUTH_API_URL, '/auth/countries', { signedIn: false })).countries.filter(isCountryId),
};

const DAY_SECONDS = 24 * 60 * 60;
/** Seconds since the token was issued (read from its payload; the APIs check the signature). */
export function tokenAge(token: string): number {
  try {
    const base64 = token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const { iat } = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))) as { iat?: unknown };
    return typeof iat === 'number' ? Math.max(0, Math.floor(Date.now() / 1000) - iat) : 0;
  } catch {
    return 0;
  }
}

/** Renews the login once it is a day old: a driver who uses the app never has to sign in again. */
export async function renewLogin() {
  const { token, replaceToken } = useSession.getState();
  if (!token || tokenAge(token) < DAY_SECONDS) return;
  // An ended session (401) signs out inside `call`; other failures keep the current token.
  const renewed = await auth.refresh().catch(() => null);
  if (renewed && useSession.getState().token === token) replaceToken(renewed.token);
}

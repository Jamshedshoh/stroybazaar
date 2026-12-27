import type { MediaApi, SupplierApi } from '@stroybazaar/api-client';
import { onHost, parseOnHost } from '@stroybazaar/shared';
import { devHost } from '@/api/host';
import { query } from '@/api/query';
import { unregisterDevice } from '@/lib/pushDevice';
import { translator } from '@/i18n';
import { useLocale } from '@/store/locale';
import { useSession } from '@/store/session';

const base = (value: string | undefined, fallback: string) => onHost((value ?? fallback).replace(/\/$/, ''), devHost);

/**
 * Where the APIs are. On a phone (Expo Go), localhost becomes the computer the app was loaded
 * from; set EXPO_PUBLIC_* only for servers elsewhere (see .env.example).
 */
export const AUTH_API_URL = base(process.env.EXPO_PUBLIC_AUTH_API_URL, 'http://localhost:4004/v1');
export const SUPPLIER_API_URL = base(process.env.EXPO_PUBLIC_SUPPLIER_API_URL, 'http://localhost:4002/v1');
export const MEDIA_API_URL = base(process.env.EXPO_PUBLIC_MEDIA_API_URL, 'http://localhost:4003/v1');
/** apps/message-api, where the phone is recorded for push (lib/pushDevice.ts). */
export { MESSAGE_API_URL } from '@/lib/pushDevice';

/** An error response from an API (`{ code, message }`), or 0 / NETWORK when it can't be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

interface Options {
  method?: string;
  body?: unknown;
  form?: FormData;
  /** Send the login and X-Supplier-Id (supplier-api, media-api). */
  asSupplier?: boolean;
}

async function call<T>(root: string, path: string, { method = 'GET', body, form, asSupplier = true }: Options = {}): Promise<T> {
  const { token, supplierId, signOut } = useSession.getState();
  const locale = useLocale.getState().locale;
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': locale };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (asSupplier && token) headers.Authorization = `Bearer ${token}`;
  if (asSupplier && supplierId) headers['X-Supplier-Id'] = supplierId;

  let response: Response;
  try {
    response = await fetch(`${root}${path}`, {
      method,
      headers,
      body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', translator(locale).t('common.offline', { url: root }));
  }
  if (response.status === 204) return undefined as T;
  const data = await response
    .text()
    .then((text) => parseOnHost(text, devHost))
    .catch(() => ({}));
  if (!response.ok) {
    // An expired or ended login: forget it so the app asks again. (Other 401s, such as a wrong
    // current password, keep it.)
    if (response.status === 401 && data.code === 'UNAUTHORIZED' && asSupplier && token) signOut();
    throw new ApiError(response.status, data.code ?? 'HTTP_ERROR', data.message ?? translator(locale).t('common.error'));
  }
  return data as T;
}

const client = (root: string) => ({
  get: <T>(path: string) => call<T>(root, path),
  post: <T>(path: string, body: unknown) => call<T>(root, path, { method: 'POST', body }),
  patch: <T>(path: string, body: unknown) => call<T>(root, path, { method: 'PATCH', body }),
  put: <T>(path: string, body: unknown) => call<T>(root, path, { method: 'PUT', body }),
  delete: <T>(path: string) => call<T>(root, path, { method: 'DELETE' }),
});

export const supplier = client(SUPPLIER_API_URL);

/** The product catalog, for classifying a product (supplier-api). */
export const catalog = {
  /** Subgroups matching words in any language, each with its place in the catalog (at most 20). */
  searchSubgroups: (search: string) => supplier.get<SupplierApi['SubgroupMatch'][]>(`/catalog/subgroups${query({ search: search.trim().slice(0, 100) })}`),
  /** The categories, or the groups or subgroups under one, to browse to a subgroup. */
  browse: (parentId?: string) => supplier.get<SupplierApi['SupplierCatalogNode'][]>(`/catalog/nodes${query({ parentId })}`),
  /** A subgroup with the fields its products are described by, in form order. */
  fetchSubgroup: (subgroupId: string) => supplier.get<SupplierApi['SupplierSubgroup']>(`/catalog/subgroups/${encodeURIComponent(subgroupId)}`),
  /** The units products are sold in. */
  fetchUnits: () => supplier.get<SupplierApi['SellUnit'][]>('/units'),
};

export const media = {
  ...client(MEDIA_API_URL),
  /**
   * Upload an image (JPEG, PNG or WebP, at most 5 MB) as one of your supplier's uploads.
   * On a phone pass `{ uri, name, type }` (React Native sends it as a file part); in a browser
   * pass a Blob.
   */
  upload(file: Blob | { uri: string; name: string; type: string }, fileName: string, caption?: string): Promise<MediaApi['Media']> {
    const form = new FormData();
    if (file instanceof Blob) form.append('file', file, fileName);
    else form.append('file', { ...file, name: fileName } as unknown as Blob);
    if (caption?.trim()) form.append('caption', caption.trim());
    return call(MEDIA_API_URL, '/uploads', { method: 'POST', form });
  },
};

type ResetTarget = { phone: string } | { email: string };
type Session = { token: string };
/** The password was right and an SMS code is needed too. */
export type CodeRequired = { codeRequired: true; challengeToken: string; expiresIn: number; to: string };
const publicAuth = <T>(path: string, body: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body, asSupplier: false });
const signedInAuth = <T>(path: string, body?: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body });

/**
 * Sign-in, first password, password reset and change, and adding email sign-in, from auth-api,
 * which every app shares. `app: 'supplier'`: auth-api refuses accounts that aren't supplier staff
 * (403 NO_SUPPLIER) and records logins as supplier-app logins, as for the supplier website.
 */
export const auth = {
  /**
   * Phone + password. Answers a session, or `codeRequired` when the admins' switches ask for an SMS
   * code too (then verifyLoginCode). 409 PASSWORD_NOT_SET for accounts that must set one first.
   */
  passwordLogin: (phone: string, password: string) =>
    publicAuth<Session | CodeRequired>('/auth/password/login', { phone, password, app: 'supplier' }),
  /** The code step of a sign-in. 401 CHALLENGE_INVALID: enter the password again. */
  verifyLoginCode: (challengeToken: string, code: string) => publicAuth<Session>('/auth/password/login/verify', { challengeToken, code }),
  /** Sends the sign-in code again (throttled like every code). */
  resendLoginCode: (challengeToken: string) => publicAuth<{ to: string }>('/auth/password/login/resend', { challengeToken }),
  /** One SMS code for an account that has no password yet. */
  requestSetupCode: (phone: string) => publicAuth<{ sent: boolean }>('/auth/otp/request', { phone, app: 'supplier' }),
  verifySetupCode: (phone: string, code: string) =>
    publicAuth<{ setupToken: string }>('/auth/otp/verify', { phone, code, app: 'supplier' }),
  setPassword: (setupToken: string, password: string) => publicAuth<Session>('/auth/password/setup', { setupToken, password }),
  /** Forgot password: the code goes by email when the account has one, else SMS. */
  requestReset: (target: ResetTarget) =>
    publicAuth<{ channel: 'sms' | 'email'; to: string }>('/auth/password/reset/request', {
      ...('email' in target ? { email: target.email.trim().toLowerCase() } : target),
      app: 'supplier',
    }),
  confirmReset: (target: ResetTarget, code: string, password: string) =>
    publicAuth<Session>('/auth/password/reset/confirm', { ...target, code, password, app: 'supplier' }),
  /** Email sign-in, step 1: auth-api checks the password, then emails a code. */
  requestEmailCode: (email: string, password: string) =>
    publicAuth<{ sent: boolean }>('/auth/email/request', { email: email.trim().toLowerCase(), password }),
  /** Email sign-in, step 2: the emailed code. */
  verifyEmailCode: (email: string, code: string) => publicAuth<Session>('/auth/email/verify', { email, code, app: 'supplier' }),
  /** Adding email sign-in to the signed-in account: a code to the email, then the code. */
  requestEmailLink: (email: string) => signedInAuth<{ sent: boolean }>('/auth/email/link/request', { email: email.trim().toLowerCase() }),
  confirmEmailLink: (email: string, code: string) => signedInAuth<{ email: string | null }>('/auth/email/link/confirm', { email, code }),
  /** Ends other sessions; returns the new token for this one. */
  changePassword: (currentPassword: string, newPassword: string) =>
    signedInAuth<Session>('/auth/password/change', { currentPassword, newPassword }),
  /** A new 30-day token for this session. */
  refresh: () => signedInAuth<Session>('/auth/refresh'),
  /** Ends every session of the account. */
  logout: () => signedInAuth<void>('/auth/logout'),
};

/** Clients renew a sign-in once its token is more than a day old. */
export const RENEW_AFTER_SECONDS = 24 * 60 * 60;

/** Seconds since the token was issued (read from its payload; the APIs check the signature). */
export function tokenAge(token: string): number {
  try {
    const payload = token.split('.')[1];
    if (!payload) return 0;
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const { iat } = JSON.parse(atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '='))) as { iat?: unknown };
    return typeof iat === 'number' ? Math.max(0, Math.floor(Date.now() / 1000) - iat) : 0;
  } catch {
    return 0;
  }
}

/** Logs out everywhere on auth-api, then forgets the login here (even when offline). */
export async function logOut() {
  // Forget the phone for push first, while the login still works.
  const { token } = useSession.getState();
  if (token) await unregisterDevice(token);
  await auth.logout().catch(() => undefined);
  useSession.getState().signOut();
}

/** Renews the login once it is over a day old, so a supplier using the app never has to sign in again. */
export async function renewLogin() {
  const { token, replaceToken } = useSession.getState();
  if (!token || tokenAge(token) < RENEW_AFTER_SECONDS) return;
  // An ended session (401) signs out inside `call`; other failures keep the current token.
  const renewed = await auth.refresh().catch(() => null);
  if (renewed && useSession.getState().token === token) replaceToken(renewed.token);
}

/** A message to show for any error. */
export const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

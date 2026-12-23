import type { MediaApi } from '@stroybazaar/api-client';
import { onHost, parseOnHost } from '@stroybazaar/shared';
import { devHost } from '@/api/host';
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
    // An expired or revoked login: forget it so the app asks again.
    if (response.status === 401 && asSupplier && token) signOut();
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

/** Sign-in (phone or email) and adding email sign-in, from auth-api, which every app shares. */
export const auth = {
  requestOtp: (phone: string) =>
    call<{ sent: boolean; expiresIn: number }>(AUTH_API_URL, '/auth/otp/request', { method: 'POST', body: { phone }, asSupplier: false }),
  verifyOtp: (phone: string, code: string) =>
    // `app: 'supplier'`: auth-api refuses numbers that aren't supplier staff (403 NO_SUPPLIER)
    // and records the login as a supplier-app login, as for the supplier website.
    call<{ token: string }>(AUTH_API_URL, '/auth/otp/verify', { method: 'POST', body: { phone, code, app: 'supplier' }, asSupplier: false }),
  /** Email sign-in, step 1: auth-api checks the password, then emails a code. */
  requestEmailCode: (email: string, password: string) =>
    call<{ sent: boolean; expiresIn: number }>(AUTH_API_URL, '/auth/email/request', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
      asSupplier: false,
    }),
  /** Email sign-in, step 2: the emailed code; same supplier-app rules as phone sign-in. */
  verifyEmailCode: (email: string, code: string) =>
    call<{ token: string }>(AUTH_API_URL, '/auth/email/verify', { method: 'POST', body: { email, code, app: 'supplier' }, asSupplier: false }),
  /** Adding email sign-in to the signed-in account, step 1: a code to the email. */
  requestEmailLink: (email: string) =>
    call<{ sent: boolean; expiresIn: number }>(AUTH_API_URL, '/auth/email/link/request', { method: 'POST', body: { email: email.trim().toLowerCase() } }),
  /** Step 2: the code and a password (12+ characters, one special). */
  confirmEmailLink: (email: string, code: string, password: string) =>
    call<{ email: string | null }>(AUTH_API_URL, '/auth/email/link/confirm', { method: 'POST', body: { email, code, password } }),
};

/** A message to show for any error. */
export const errorText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

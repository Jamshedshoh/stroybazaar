import type { AgentApi, Auth, DeliveryApi, HelpApi, MediaApi, PaymentApi, SupplierApi, TrackerApi } from '@stroybazaar/api-client';
import { deliveryErrorText, trackingErrorText, staffErrorText, isCountryId, onHost, parseOnHost, type CountryId, type Locale } from '@stroybazaar/shared';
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
/** apps/help-api: the supplier's requests to StroyBazaar (Help → My requests). */
export const HELP_API_URL = base(process.env.EXPO_PUBLIC_HELP_API_URL, 'http://localhost:4006/v1');
/** apps/agent-api: the assistant. */
export const AGENT_API_URL = base(process.env.EXPO_PUBLIC_AGENT_API_URL, 'http://localhost:4007/v1');
/** apps/delivery-api: delivery prices and the supplier's own drivers. */
export const DELIVERY_API_URL = base(process.env.EXPO_PUBLIC_DELIVERY_API_URL, 'http://localhost:4009/v1');
/** apps/payment-api: what the supplier paid for. Nothing is sold in the app: the stores want their own payment for that. */
export const PAYMENT_API_URL = base(process.env.EXPO_PUBLIC_PAYMENT_API_URL, 'http://localhost:4010/v1');
/** apps/tracker-api: what buyers can follow of a delivery. */
export const TRACKER_API_URL = base(process.env.EXPO_PUBLIC_TRACKER_API_URL, 'http://localhost:4011/v1');
/** apps/message-api, where the phone is recorded for push (lib/pushDevice.ts). */
export { MESSAGE_API_URL } from '@/lib/pushDevice';

/**
 * An error response from an API (`{ code, message, details }`), or 0 / NETWORK when it can't be reached. `details`
 * names, for one, the country of a refused phone number.
 */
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
    throw new ApiError(response.status, data.code ?? 'HTTP_ERROR', data.message ?? translator(locale).t('common.error'), data.details);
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

/** The supplier's people (supplier-api), for its masters. */
export const staff = {
  list: () => supplier.get<SupplierApi['StaffMember'][]>('/staff'),
  add: (input: SupplierApi['NewStaffMember']) => supplier.post<SupplierApi['StaffMember']>('/staff', input),
  setMaster: (userId: string, isMaster: boolean) => supplier.patch<SupplierApi['StaffMember']>(`/staff/${encodeURIComponent(userId)}`, { isMaster }),
  remove: (userId: string) => supplier.delete<void>(`/staff/${encodeURIComponent(userId)}`),
};

/** What went wrong with a change of the staff, in the person's language. */
export function staffErrorMessage(error: unknown, locale: Locale): string | null {
  if (!(error instanceof Error)) return null;
  return (error instanceof ApiError && staffErrorText(error.code, locale)) || error.message;
}

const help = client(HELP_API_URL);

/** The supplier's requests to StroyBazaar (help-api), shared by its staff; sent with X-Supplier-Id like supplier-api. */
export const helpRequests = {
  list: () => help.get<HelpApi['MyHelpRequest'][]>('/supplier/requests'),
  /** Opening a request marks StroyBazaar's replies read. */
  get: (requestId: string) => help.get<HelpApi['MyHelpRequestThread']>(`/supplier/requests/${encodeURIComponent(requestId)}`),
  /** 429 TOO_MANY_REQUESTS: 10 new requests in 24 hours. */
  open: (input: { topic: HelpApi['HelpTopic']; text: string; orderId?: string }) =>
    help.post<HelpApi['MyHelpRequest']>('/supplier/requests', { ...input, source: 'app' }),
  addMessage: (requestId: string, text: string) =>
    help.post<HelpApi['PersonHelpMessage']>(`/supplier/requests/${encodeURIComponent(requestId)}/messages`, { text }),
};

const chat = client(AGENT_API_URL);

export type Conversation = NonNullable<AgentApi['AssistantConversation']>;
export type CardRow = AgentApi['AssistantCard'];
export type Availability = AgentApi['AssistantAvailability'];

/** The assistant's chat (agent-api), as the signed-in person and for the supplier they work as. */
export const agent = {
  availability: () => chat.get<Availability>('/assistant'),
  /** The chat to go on with, from any device; null when there is none from the last 24 hours. */
  latest: () => chat.get<Conversation | null>('/conversations/latest'),
  start: () => chat.post<Conversation>('/conversations', {}),
  conversation: (id: string) => chat.get<Conversation>(`/conversations/${encodeURIComponent(id)}`),
  send: (id: string, message: AgentApi['SendAssistantMessage']) => chat.post<Conversation>(`/conversations/${encodeURIComponent(id)}/messages`, message),
  /** The supplier's tap; `draft` holds their changes to a product. */
  approve: (cardId: string, draft?: AgentApi['ProductDraft']) => chat.post<CardRow>(`/cards/${encodeURIComponent(cardId)}/approve`, draft ? { draft } : {}),
  /** A photo for the next message, as in `media.upload`. */
  upload(file: Blob | { uri: string; name: string; type: string }, fileName: string) {
    const form = new FormData();
    if (file instanceof Blob) form.append('file', file, fileName);
    else form.append('file', file as unknown as Blob);
    return call<AgentApi['AssistantFile']>(AGENT_API_URL, '/files', { method: 'POST', form });
  },
  /** Where a chat photo is, with the login it needs. */
  photo(fileId: string) {
    const { token, supplierId } = useSession.getState();
    return { uri: `${AGENT_API_URL}/files/${encodeURIComponent(fileId)}`, headers: { Authorization: `Bearer ${token}`, ...(supplierId && { 'X-Supplier-Id': supplierId }) } };
  },
};

const loads = client(DELIVERY_API_URL);
const orderPath = (orderId: string) => `/supplier/orders/${encodeURIComponent(orderId)}`;

/** Delivery prices, the supplier's own drivers and how orders reach buyers (delivery-api). */
export const delivery = {
  /** What the buyer pays for the delivery of an order. They accept it before the order is sent. */
  setPrice: (orderId: string, price: number) => loads.put<void>(`${orderPath(orderId)}/delivery-price`, { price }),
  cancelOrder: (orderId: string, reason: string) => loads.post<void>(`${orderPath(orderId)}/cancel`, { reason }),
  /** Covered or not, pickup addresses, and the usual prices. */
  settings: () => loads.get<DeliveryApi['DeliverySettings']>('/supplier/delivery-settings'),
  saveSettings: (input: DeliveryApi['DeliverySettingsInput']) => loads.patch<DeliveryApi['DeliverySettings']>('/supplier/delivery-settings', input),
  ownDrivers: () => loads.get<DeliveryApi['SavedOwnDriver'][]>('/supplier/own-drivers'),
  addOwnDriver: (input: DeliveryApi['NewOwnDriver']) => loads.post<DeliveryApi['SavedOwnDriver']>('/supplier/own-drivers', input),
  changeOwnDriver: (id: string, input: DeliveryApi['OwnDriverInput']) => loads.put<DeliveryApi['SavedOwnDriver']>(`/supplier/own-drivers/${encodeURIComponent(id)}`, input),
  removeOwnDriver: (id: string) => loads.delete<void>(`/supplier/own-drivers/${encodeURIComponent(id)}`),
  sendOwnDriver: (orderId: string, input: DeliveryApi['SendOwnDriver']) => loads.put<void>(`${orderPath(orderId)}/own-driver`, input),
  ready: (orderId: string) => loads.post<void>(`${orderPath(orderId)}/ready`, {}),
  takeOver: (orderId: string, deliveryAddress?: string) => loads.post<void>(`${orderPath(orderId)}/take-over`, { deliveryAddress }),
  /** The driver from the load board of before who has, or had, the order. */
  oldLoad: async (orderId: string) => (await loads.get<DeliveryApi['SupplierLoad'][]>(`/supplier/deliveries?orderIds=${encodeURIComponent(orderId)}`))[0] ?? null,
  dropOldDriver: (loadId: string) => loads.post<void>(`/supplier/loads/${encodeURIComponent(loadId)}/drop`, {}),
};

const follow = client(TRACKER_API_URL);

/** Whether buyers can follow a delivery, and about when it arrives (tracker-api). */
export const tracking = {
  of: async (orderId: string) => (await follow.get<TrackerApi['OrderTracking'][]>(`/supplier/tracking?orderIds=${encodeURIComponent(orderId)}`))[0]?.tracking ?? null,
  set: (orderId: string, on: boolean) => follow.put<TrackerApi['Tracking']>(`${orderPath(orderId)}/tracking`, { on }),
  setArrival: (orderId: string, at: string | null) => follow.put<TrackerApi['Tracking']>(`${orderPath(orderId)}/arrival`, { at }),
  settings: () => follow.get<TrackerApi['TrackingSettings']>('/supplier/tracking-settings'),
  saveSettings: (input: TrackerApi['TrackingSettings']) => follow.put<TrackerApi['TrackingSettings']>('/supplier/tracking-settings', input),
};

const paid = client(PAYMENT_API_URL);

/** What the supplier paid StroyBazaar, and has of the premium features (payment-api). */
export const payments = {
  list: () => paid.get<PaymentApi['Payment'][]>('/supplier/payments'),
  premium: () => paid.get<PaymentApi['PremiumOffer'][]>('/supplier/premium'),
};

/** A refusal from delivery-api or tracker-api in the app's language; other errors keep their message. */
export function deliveryErrorMessage(error: unknown, locale: Locale): string | null {
  if (!(error instanceof Error)) return null;
  return (error instanceof ApiError && (deliveryErrorText(error.code, locale) ?? trackingErrorText(error.code, locale))) || error.message;
}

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

type Session = { token: string };
/** Which way a sign-in code went: by SMS to the phone (`to`, masked), or to the account's connected Telegram. */
export type CodeChannel = 'sms' | 'telegram';
/** The password was right and a code is needed too. */
/** `channel: null`: Telegram is connected and nothing was sent yet; the person chooses, then `resendLoginCode` sends it. */
export type CodeRequired = { codeRequired: true; challengeToken: string; expiresIn: number; to: string; channel: CodeChannel | null };
const publicAuth = <T>(path: string, body: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body, asSupplier: false });
const signedInAuth = <T>(path: string, body?: unknown) => call<T>(AUTH_API_URL, path, { method: 'POST', body });

/**
 * Sign-in (by phone only), first password, password reset and change, from auth-api,
 * which every app shares. `app: 'supplier'`: auth-api refuses accounts that aren't supplier staff
 * (403 NO_SUPPLIER) and records logins as supplier-app logins, as for the supplier website.
 */
export const auth = {
  /**
   * Phone + password. Answers a session, or `codeRequired` when a code is needed too: always for an account with
   * Telegram connected, else when the admins' switches ask (then verifyLoginCode). 409 PASSWORD_NOT_SET for
   * accounts that must set one first.
   */
  passwordLogin: (phone: string, password: string) =>
    publicAuth<Session | CodeRequired>('/auth/password/login', { phone, password, app: 'supplier' }),
  /** The code step of a sign-in. 401 CHALLENGE_INVALID: enter the password again. */
  verifyLoginCode: (challengeToken: string, code: string) => publicAuth<Session>('/auth/password/login/verify', { challengeToken, code }),
  /** Sends the sign-in code again, the same way or by SMS (`'sms'`: "Send by SMS instead"); throttled like every code. */
  resendLoginCode: (challengeToken: string, channel?: CodeChannel) =>
    // sent: false when this way's 3 codes per 10 minutes are used up (nothing went out).
    publicAuth<{ to: string; channel: CodeChannel; sent: boolean }>('/auth/password/login/resend', { challengeToken, ...(channel && { channel }) }),
  /** One SMS code for an account that has no password yet. */
  requestSetupCode: (phone: string) => publicAuth<{ sent: boolean }>('/auth/otp/request', { phone, app: 'supplier' }),
  verifySetupCode: (phone: string, code: string) =>
    publicAuth<{ setupToken: string }>('/auth/otp/verify', { phone, code, app: 'supplier' }),
  setPassword: (setupToken: string, password: string) => publicAuth<Session>('/auth/password/setup', { setupToken, password }),
  /** Forgot password: the code goes by SMS to the phone; `to` is where, masked. */
  requestReset: (phone: string) => publicAuth<{ to: string }>('/auth/password/reset/request', { phone, app: 'supplier' }),
  confirmReset: (phone: string, code: string, password: string) =>
    publicAuth<Session>('/auth/password/reset/confirm', { phone, code, password, app: 'supplier' }),
  /** Ends other sessions; returns the new token for this one. */
  changePassword: (currentPassword: string, newPassword: string) =>
    signedInAuth<Session>('/auth/password/change', { currentPassword, newPassword }),
  /** A new 30-day token for this session. */
  refresh: () => signedInAuth<Session>('/auth/refresh'),
  /** Ends every session of the account. */
  logout: () => signedInAuth<void>('/auth/logout'),
  /** The countries whose phone numbers can sign in (admin Settings); no login needed. */
  countries: async (): Promise<CountryId[]> =>
    (await call<Auth['SignInCountries']>(AUTH_API_URL, '/auth/countries', { asSupplier: false })).countries.filter(isCountryId),
  /** Sign-in codes in Telegram: whether it can be connected, and the connection. */
  telegramStatus: () => call<Auth['TelegramStatus']>(AUTH_API_URL, '/auth/telegram'),
  /** A one-time link to the bot (10 minutes); the bot answers in `language`. */
  telegramLink: (language: Locale) => signedInAuth<Auth['TelegramLink']>('/auth/telegram/link', { language }),
  telegramDisconnect: () => signedInAuth<Auth['TelegramStatus']>('/auth/telegram/disconnect'),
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

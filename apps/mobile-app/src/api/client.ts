import { HOME_COUNTRY, isCountryId, onHost, parseOnHost, type CountryId, type RfqDraftItem } from '@stroybazaar/shared';
import { devHost } from '@/api/host';
import { useStore } from '@/store/useStore';
import { unregisterDevice } from '@/utils/pushDevice';
import type {
  BuyerDelivery,
  CartItem,
  CartPricing,
  CatalogFacets,
  CatalogNodeCard,
  CatalogNodePage,
  City,
  DeliveryWay,
  HelpMessage,
  HelpPage,
  HelpTopic,
  Language,
  MyHelpRequest,
  MyHelpRequestThread,
  Order,
  PaymentMethod,
  Product,
  ProductSuggestion,
  RFQ,
  Review,
  Supplier,
  SupplierWays,
  TelegramLink,
  TelegramStatus,
  Tracking,
  User,
} from '@/types';

/**
 * The public StroyBazaar API (apps/api). On a phone (Expo Go), localhost becomes the computer the
 * app was loaded from; set EXPO_PUBLIC_API_URL only for a server elsewhere.
 */
export const API_URL = onHost((process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1').replace(/\/$/, ''), devHost);
/** Phone/SMS sign-in (apps/auth-api), shared by every app. */
export const AUTH_API_URL = onHost((process.env.EXPO_PUBLIC_AUTH_API_URL ?? 'http://localhost:4004/v1').replace(/\/$/, ''), devHost);
/** apps/help-api: the buyer's requests to StroyBazaar (Help → My requests). */
export const HELP_API_URL = onHost((process.env.EXPO_PUBLIC_HELP_API_URL ?? 'http://localhost:4006/v1').replace(/\/$/, ''), devHost);
/** apps/delivery-api: the delivery price and who brings an order. */
export const DELIVERY_API_URL = onHost((process.env.EXPO_PUBLIC_DELIVERY_API_URL ?? 'http://localhost:4009/v1').replace(/\/$/, ''), devHost);
/** apps/tracker-api: how a delivery is going. */
export const TRACKER_API_URL = onHost((process.env.EXPO_PUBLIC_TRACKER_API_URL ?? 'http://localhost:4011/v1').replace(/\/$/, ''), devHost);
/** apps/message-api, where the phone is recorded for push (utils/pushDevice.ts). */
export { MESSAGE_API_URL } from '@/utils/pushDevice';

/** An error response from the API: `{ code, message, details? }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** More about the error: for one, the country of a refused phone number. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, root = API_URL): Promise<T> {
  const { session, language, setSession } = useStore.getState();
  let response: Response;
  try {
    response = await fetch(`${root}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'Accept-Language': language,
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(session && { Authorization: `Bearer ${session.token}` }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', `Can't reach the server at ${root}.`);
  }
  if (response.status === 204) return undefined as T;
  const data = await response
    .text()
    .then((text) => parseOnHost(text, devHost))
    .catch(() => ({}));
  if (!response.ok) {
    // An expired or ended login: sign out so the app asks again. (Other 401s, such as a wrong
    // current password, keep it.)
    if (response.status === 401 && data.code === 'UNAUTHORIZED' && session) setSession(null);
    throw new ApiError(response.status, data.code ?? 'HTTP_ERROR', data.message ?? `Request failed (${response.status})`, data.details);
  }
  return data as T;
}

// Built by hand: React Native's URLSearchParams ignores an array of pairs, which silently
// dropped the city filter on phones (web was fine).
const query = (params: Record<string, string | number | undefined>) => {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== '')
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

// Login (auth-api). Buyers sign in with phone + password: no SMS. Accounts without a password get
// one SMS code to set one; new buyers sign up with one SMS code.

type Token = { token: string };
const authPost = <T>(path: string, body?: unknown) => request<T>('POST', path, body, AUTH_API_URL);

/** Which way a sign-in code went: by SMS to the phone (`to`, masked), or to the account's connected Telegram. */
export type CodeChannel = 'sms' | 'telegram';

/**
 * The password was right and a code is needed too: always for an account with Telegram connected, else when the
 * admins' switches ask. Then verifyLoginCode. `channel: null`: Telegram is connected and nothing was sent yet; the
 * person chooses Telegram or SMS, and resendLoginCode sends the code that way.
 */
export type CodeRequired = { codeRequired: true; challengeToken: string; expiresIn: number; to: string; channel: CodeChannel | null };

/** 409 PASSWORD_NOT_SET: the account must set a password first (requestSetupCode). */
export async function passwordLogin(phone: string, password: string): Promise<Token | CodeRequired> {
  return authPost('/auth/password/login', { phone, password, app: 'buyer' });
}

/** The code step of a sign-in. 401 CHALLENGE_INVALID: the 10 minutes ran out; enter the password again. */
export async function verifyLoginCode(challengeToken: string, code: string): Promise<Token> {
  return authPost('/auth/password/login/verify', { challengeToken, code });
}

/**
 * Sends the sign-in code the way the person chose (`'telegram'` or `'sms'`), or again: the same way, or by SMS (`'sms'`:
 * "Send by SMS instead"). Throttled like every code: `sent: false` when this way's 3 per 10 minutes are used up and
 * nothing went out. The answer says which way it went.
 */
export async function resendLoginCode(challengeToken: string, channel?: CodeChannel): Promise<{ to: string; channel: CodeChannel; sent: boolean }> {
  return authPost('/auth/password/login/resend', { challengeToken, ...(channel && { channel }) });
}

/** One SMS code for an account that has no password yet. */
export async function requestSetupCode(phone: string): Promise<{ sent: boolean }> {
  return authPost('/auth/otp/request', { phone, app: 'buyer' });
}

export async function verifySetupCode(phone: string, code: string): Promise<{ setupToken: string }> {
  return authPost('/auth/otp/verify', { phone, code, app: 'buyer' });
}

export async function setPassword(setupToken: string, password: string): Promise<Token> {
  return authPost('/auth/password/setup', { setupToken, password });
}

/**
 * Sign-up, step 1: one SMS code while the admins' sign-up code is on (`codeSent: false` while it is
 * off). 409 PHONE_TAKEN for a phone that already has an account.
 */
export async function requestSignUp(phone: string): Promise<{ codeSent: boolean }> {
  return authPost('/auth/signup/request', { phone });
}

/**
 * Sign-up, step 2: a password, an optional name, and the code when one was sent (`code` null).
 * 409 CODE_REQUIRED: the sign-up code was turned on meanwhile; start again from step 1.
 */
export async function confirmSignUp(phone: string, code: string | null, password: string, name?: string): Promise<Token> {
  return authPost('/auth/signup/confirm', { phone, ...(code && { code }), password, ...(name?.trim() && { name: name.trim() }) });
}

/** Forgot password: the code goes by SMS to the phone; `to` is where, masked. */
export async function requestReset(phone: string): Promise<{ to: string }> {
  return authPost('/auth/password/reset/request', { phone, app: 'buyer' });
}

export async function confirmReset(phone: string, code: string, password: string): Promise<Token> {
  return authPost('/auth/password/reset/confirm', { phone, code, password, app: 'buyer' });
}

/** Ends the other sessions; returns the new token for this one. */
export async function changePassword(currentPassword: string, newPassword: string): Promise<Token> {
  return authPost('/auth/password/change', { currentPassword, newPassword });
}

/** Sign-in codes in Telegram: whether it can be connected, and the connection. */
/** The countries whose phone numbers can sign in (admin Settings); Tajikistan alone when auth-api can't say. */
export async function signInCountries(): Promise<CountryId[]> {
  try {
    const { countries } = await request<{ countries: string[] }>('GET', '/auth/countries', undefined, AUTH_API_URL);
    return countries.filter(isCountryId);
  } catch {
    return [HOME_COUNTRY];
  }
}

export async function telegramStatus(): Promise<TelegramStatus> {
  return request('GET', '/auth/telegram', undefined, AUTH_API_URL);
}

/** A one-time link to the bot (10 minutes); the bot answers in `language`. */
export async function telegramLink(language: Language): Promise<TelegramLink> {
  return authPost('/auth/telegram/link', { language });
}

export async function telegramDisconnect(): Promise<TelegramStatus> {
  return authPost('/auth/telegram/disconnect');
}

/** Logs out everywhere on auth-api, then forgets the login here (even when offline). */
export async function logOut(): Promise<void> {
  // Forget the phone for push first, while the login still works.
  const token = useStore.getState().session?.token;
  if (token) await unregisterDevice(token);
  await authPost('/auth/logout').catch(() => undefined);
  useStore.getState().setSession(null);
}

/** Clients renew a sign-in once its token is more than a day old. */
export const RENEW_AFTER_SECONDS = 24 * 60 * 60;

/** Seconds since the token was issued (read from its payload; the API checks the signature). */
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

/** Renews the login once it is over a day old, so a buyer using the app never has to sign in again. */
export async function renewLogin(): Promise<void> {
  const session = useStore.getState().session;
  if (!session || tokenAge(session.token) < RENEW_AFTER_SECONDS) return;
  // An ended session (401) signs out inside `request`; other failures keep the current token.
  const renewed = await authPost<Token>('/auth/refresh').catch(() => null);
  const current = useStore.getState().session;
  if (renewed && current?.token === session.token) useStore.getState().setSession({ ...current, token: renewed.token });
}

/** The signed-in account. */
export async function fetchMe(): Promise<User> {
  return request('GET', '/me');
}

// Catalog (public)

/** The categories; with `city`, only those with something listed by suppliers delivering there. */
export async function fetchRootNodes(city?: City): Promise<CatalogNodeCard[]> {
  return request('GET', `/catalog/nodes${query({ city })}`);
}

/** The catalog nodes moderators chose for the home screen, leaving out those with nothing listed in `city`. */
export async function fetchHomeNodes(city?: City): Promise<CatalogNodeCard[]> {
  return request('GET', `/catalog/home${query({ city })}`);
}

/** A catalog node with its path and the levels under it (a shortcut answers with its target). */
export async function fetchNode(nodeId: string, city?: City): Promise<CatalogNodePage> {
  return request('GET', `/catalog/nodes/${encodeURIComponent(nodeId)}${query({ city })}`);
}

/** The filters for the products under a node, counted with the other filters applied. */
export async function fetchFacets(filter: { nodeId?: string; filters?: string; priceMin?: number; priceMax?: number; city?: City }): Promise<CatalogFacets> {
  return request('GET', `/catalog/facets${query(filter)}`);
}

/**
 * Products: under a catalog node, matching spec filters (`label:value,…;label:min..max`) and a price
 * range, of one supplier, only those of suppliers delivering to `city` when given.
 */
export async function fetchProducts(
  filter: { nodeId?: string; filters?: string; priceMin?: number; priceMax?: number; supplierId?: string; city?: City } = {},
): Promise<Product[]> {
  return request('GET', `/products${query(filter)}`);
}

/** Products fitting what a buyer types for a quote request, best first, from suppliers delivering to `city`. */
export async function searchProducts(search: string, city: City): Promise<ProductSuggestion[]> {
  return request('GET', `/catalog/product-suggestions${query({ search, city })}`);
}

export async function fetchProduct(id: string): Promise<Product> {
  return request('GET', `/products/${encodeURIComponent(id)}`);
}

/** The buyers' Help page: FAQs and Telegram links. No sign-in needed. */
export async function fetchHelp(): Promise<HelpPage> {
  return request('GET', '/help');
}

// Requests to StroyBazaar (help-api). Telegram ones show too once the chat is linked to the account.

/** The buyer's requests, newest activity first. */
export async function fetchMyRequests(): Promise<MyHelpRequest[]> {
  return request('GET', '/requests', undefined, HELP_API_URL);
}

/** A request and its messages; opening it marks StroyBazaar's replies read. */
export async function fetchRequest(id: string): Promise<MyHelpRequestThread> {
  return request('GET', `/requests/${encodeURIComponent(id)}`, undefined, HELP_API_URL);
}

/** 429 TOO_MANY_REQUESTS: 10 new requests in 24 hours. */
export async function openHelpRequest(input: { topic: HelpTopic; text: string; orderId?: string }): Promise<MyHelpRequest> {
  return request('POST', '/requests', { ...input, source: 'app' }, HELP_API_URL);
}

export async function addHelpMessage(id: string, text: string): Promise<HelpMessage> {
  return request('POST', `/requests/${encodeURIComponent(id)}/messages`, { text }, HELP_API_URL);
}

/** Verified suppliers, only those delivering to `city` when given. */
export async function fetchSuppliers(city?: City): Promise<Supplier[]> {
  return request('GET', `/suppliers${query({ city })}`);
}

export async function fetchSupplier(id: string): Promise<Supplier> {
  return request('GET', `/suppliers/${encodeURIComponent(id)}`);
}

export async function fetchReviews(supplierId: string): Promise<Review[]> {
  return request('GET', `/suppliers/${encodeURIComponent(supplierId)}/reviews`);
}

// Quote requests (signed in)

export async function fetchRFQs(): Promise<RFQ[]> {
  return request('GET', '/rfqs');
}

export async function fetchRFQ(id: string): Promise<RFQ> {
  return request('GET', `/rfqs/${encodeURIComponent(id)}`);
}

export interface CreateRFQInput {
  /** Catalog products, or anything else by name and unit. */
  items: RfqDraftItem[];
  city: City;
  deliveryLocation: string;
  neededBy: string;
}

export async function createRFQ(input: CreateRFQInput): Promise<RFQ> {
  return request('POST', '/rfqs', input);
}

/** Demo only: verified suppliers in the request's city reply with quotes. */
export async function simulateSupplierQuotes(rfqId: string): Promise<RFQ> {
  return request('POST', `/rfqs/${encodeURIComponent(rfqId)}/quotes/simulate`);
}

export async function awardQuote(rfqId: string, quoteId: string): Promise<RFQ> {
  return request('POST', `/rfqs/${encodeURIComponent(rfqId)}/award`, { quoteId });
}

// Orders (signed in)

export async function fetchOrders(): Promise<Order[]> {
  return request('GET', '/orders');
}

/** The cart priced as checkout will charge it, one group per supplier (no sign-in needed). */
export async function priceCart(lines: CartItem[]): Promise<CartPricing> {
  return request('POST', '/cart/price', { lines });
}

export interface CreateOrdersInput {
  /** One per supplier, as `priceCart` grouped them; `expectedTotal` is the total the buyer saw. */
  groups: { supplierId: string; lines: CartItem[]; expectedTotal: number; way: DeliveryWay }[];
  city: City;
  paymentMethod: PaymentMethod;
  /** Left out of the orders that are picked up. */
  deliveryAddress: string;
  /** Called as each supplier's order is placed, so the cart can drop those lines at once. */
  onPlaced?: (supplierId: string, order: Order) => void;
}

/**
 * The API takes one supplier per order, so the cart becomes one order per supplier. A group whose
 * prices changed since they were shown fails with `PRICES_CHANGED`; the groups placed before it stay
 * placed (and `onPlaced` has reported them).
 */
export async function createOrders(input: CreateOrdersInput): Promise<Order[]> {
  const orders: Order[] = [];
  for (const group of input.groups) {
    const order = await request<Order>('POST', '/orders', {
      lines: group.lines,
      city: input.city,
      paymentMethod: input.paymentMethod,
      way: group.way,
      deliveryAddress: group.way === 'pickup' ? '' : input.deliveryAddress,
      expectedTotal: group.expectedTotal,
    });
    orders.push(order);
    input.onPlaced?.(group.supplierId, order);
  }
  return orders;
}

export async function confirmReceipt(orderId: string): Promise<Order> {
  return request('POST', `/orders/${encodeURIComponent(orderId)}/confirm-receipt`);
}

/** How orders from these suppliers can get to a buyer in the city (no sign-in needed). */
export async function fetchDeliveryWays(supplierIds: string[], city: City): Promise<SupplierWays[]> {
  return supplierIds.length === 0 ? [] : request('GET', `/delivery-ways${query({ supplierIds: supplierIds.join(','), city })}`);
}

// How one's own order arrives (delivery-api)

const buyerOrder = (orderId: string) => `/buyer/orders/${encodeURIComponent(orderId)}`;

/** Another way to get the order, while that is possible. */
export async function changeWay(orderId: string, way: DeliveryWay, deliveryAddress?: string): Promise<void> {
  return request('POST', `${buyerOrder(orderId)}/way`, { way, deliveryAddress }, DELIVERY_API_URL);
}

// Each answer sends the price that was shown, so a price changed meanwhile is never accepted unseen.
export async function acceptPrice(orderId: string, price: number): Promise<void> {
  return request('POST', `${buyerOrder(orderId)}/delivery-price/accept`, { price }, DELIVERY_API_URL);
}

export async function declinePrice(orderId: string, price: number, note?: string): Promise<void> {
  return request('POST', `${buyerOrder(orderId)}/delivery-price/decline`, { price, note }, DELIVERY_API_URL);
}

export async function cancelOrder(orderId: string, reason?: string): Promise<void> {
  return request('POST', `${buyerOrder(orderId)}/cancel`, { reason }, DELIVERY_API_URL);
}

/** Does without a driver from the load board of before. */
export async function dropDriver(loadId: string): Promise<void> {
  return request('POST', `/buyer/loads/${encodeURIComponent(loadId)}/drop`, {}, DELIVERY_API_URL);
}

/** Who brings the order and where it is; null without a driver from the load board of before. */
export async function fetchDelivery(orderId: string): Promise<BuyerDelivery | null> {
  return (await request<{ delivery: BuyerDelivery | null }>('GET', `/buyer/orders/${encodeURIComponent(orderId)}/delivery`, undefined, DELIVERY_API_URL)).delivery;
}

/** About when the order arrives and whose turn it is; `on` is false when the supplier doesn't let the buyer follow it. */
export async function fetchTracking(orderId: string): Promise<Tracking> {
  return request('GET', `${buyerOrder(orderId)}/tracking`, undefined, TRACKER_API_URL);
}

export interface SubmitReviewInput {
  supplierId: string;
  orderId?: string;
  rating: number;
  comment: string;
}

export async function submitReview(input: SubmitReviewInput): Promise<Review> {
  return request('POST', '/reviews', input);
}

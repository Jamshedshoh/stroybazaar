import { onHost, parseOnHost } from '@stroybazaar/shared';
import { devHost } from '@/api/host';
import { useStore } from '@/store/useStore';
import type {
  Category,
  City,
  Order,
  PaymentMethod,
  Product,
  RFQ,
  Review,
  Supplier,
  User,
} from '@/types';

/**
 * The public StroyBazaar API (apps/api). On a phone (Expo Go), localhost becomes the computer the
 * app was loaded from; set EXPO_PUBLIC_API_URL only for a server elsewhere.
 */
export const API_URL = onHost((process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/v1').replace(/\/$/, ''), devHost);
/** Phone/SMS sign-in (apps/auth-api), shared by every app. */
export const AUTH_API_URL = onHost((process.env.EXPO_PUBLIC_AUTH_API_URL ?? 'http://localhost:4004/v1').replace(/\/$/, ''), devHost);

/** An error response from the API: `{ code, message, details? }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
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
    // An expired or revoked login: sign out so the app asks again.
    if (response.status === 401 && session) setSession(null);
    throw new ApiError(response.status, data.code ?? 'HTTP_ERROR', data.message ?? `Request failed (${response.status})`);
  }
  return data as T;
}

// Built by hand: React Native's URLSearchParams ignores an array of pairs, which silently
// dropped the city filter on phones (web was fine).
const query = (params: Record<string, string | undefined>) => {
  const parts = Object.entries(params)
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  return parts.length ? `?${parts.join('&')}` : '';
};

// Login

export async function requestOtp(phone: string): Promise<{ sent: boolean; expiresIn: number }> {
  return request('POST', '/auth/otp/request', { phone }, AUTH_API_URL);
}

/** Email sign-in, step 1: auth-api checks the password, then emails a code. */
export async function requestEmailCode(email: string, password: string): Promise<{ sent: boolean; expiresIn: number }> {
  return request('POST', '/auth/email/request', { email: email.trim().toLowerCase(), password }, AUTH_API_URL);
}

/** Email sign-in, step 2: the emailed code. */
export async function verifyEmailCode(email: string, code: string): Promise<{ token: string; user: User }> {
  return request('POST', '/auth/email/verify', { email, code }, AUTH_API_URL);
}

/** Adding email sign-in to the signed-in account, step 1: a code to the email. */
export async function requestEmailLink(email: string): Promise<{ sent: boolean; expiresIn: number }> {
  return request('POST', '/auth/email/link/request', { email: email.trim().toLowerCase() }, AUTH_API_URL);
}

/** Step 2: the code and a password (12+ characters, one special). */
export async function confirmEmailLink(email: string, code: string, password: string): Promise<User> {
  return request('POST', '/auth/email/link/confirm', { email, code, password }, AUTH_API_URL);
}

/** The signed-in account, including its email if it added email sign-in. */
export async function fetchMe(): Promise<User> {
  return request('GET', '/me');
}

export async function verifyOtp(phone: string, code: string): Promise<{ token: string; user: User }> {
  return request('POST', '/auth/otp/verify', { phone, code }, AUTH_API_URL);
}

// Catalog (public)

export async function fetchCategories(): Promise<Category[]> {
  return request('GET', '/categories');
}

/** Products, only those of suppliers delivering to `city` when given. */
export async function fetchProducts(filter: { categoryId?: string; supplierId?: string; city?: City } = {}): Promise<Product[]> {
  return request('GET', `/products${query(filter)}`);
}

export async function fetchProduct(id: string): Promise<Product> {
  return request('GET', `/products/${encodeURIComponent(id)}`);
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
  items: { productId: string; quantity: number }[];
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

export interface CreateOrdersInput {
  lines: { productId: string; supplierId: string; quantity: number }[];
  city: City;
  paymentMethod: PaymentMethod;
  deliveryAddress: string;
}

/** The API takes one supplier per order, so the cart becomes one order per supplier. */
export async function createOrders(input: CreateOrdersInput): Promise<Order[]> {
  const bySupplier = new Map<string, { productId: string; quantity: number }[]>();
  for (const { supplierId, productId, quantity } of input.lines) {
    bySupplier.set(supplierId, [...(bySupplier.get(supplierId) ?? []), { productId, quantity }]);
  }
  const orders: Order[] = [];
  for (const lines of bySupplier.values()) {
    orders.push(
      await request<Order>('POST', '/orders', {
        lines,
        city: input.city,
        paymentMethod: input.paymentMethod,
        deliveryAddress: input.deliveryAddress,
      }),
    );
  }
  return orders;
}

export async function confirmReceipt(orderId: string): Promise<Order> {
  return request('POST', `/orders/${encodeURIComponent(orderId)}/confirm-receipt`);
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

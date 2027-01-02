import createClient from "openapi-fetch";
import type { components as AdminComponents, paths as AdminPaths } from "./generated/admin";
import type { components as AgentComponents, paths as AgentPaths } from "./generated/agent";
import type { components as ApiComponents, paths as ApiPaths } from "./generated/api";
import type { components as AuthComponents, paths as AuthPaths } from "./generated/auth";
import type { components as DeliveryComponents, paths as DeliveryPaths } from "./generated/delivery";
import type { components as HelpComponents, paths as HelpPaths } from "./generated/help";
import type { components as MediaComponents, paths as MediaPaths } from "./generated/media";
import type { components as MessageComponents, paths as MessagePaths } from "./generated/message";
import type { components as PaymentComponents, paths as PaymentPaths } from "./generated/payment";
import type { components as TrackerComponents, paths as TrackerPaths } from "./generated/tracker";
import type { components as SupplierComponents, paths as SupplierPaths } from "./generated/supplier";

export type Api = ApiComponents["schemas"];
export type Admin = AdminComponents["schemas"];
export type Auth = AuthComponents["schemas"];
export type AuthClient = ReturnType<typeof createAuthClient>;
export type ApiClient = ReturnType<typeof createApiClient>;
export type AdminClient = ReturnType<typeof createAdminClient>;
export type SupplierApi = SupplierComponents["schemas"];
export type SupplierClient = ReturnType<typeof createSupplierClient>;
export type MediaApi = MediaComponents["schemas"];
export type MediaClient = ReturnType<typeof createMediaClient>;
export type MessageApi = MessageComponents["schemas"];
export type MessageClient = ReturnType<typeof createMessageClient>;
export type HelpApi = HelpComponents["schemas"];
export type HelpClient = ReturnType<typeof createHelpClient>;
export type AgentApi = AgentComponents["schemas"];
export type AgentClient = ReturnType<typeof createAgentClient>;
export type DeliveryApi = DeliveryComponents["schemas"];
export type DeliveryClient = ReturnType<typeof createDeliveryClient>;
export type PaymentApi = PaymentComponents["schemas"];
export type PaymentClient = ReturnType<typeof createPaymentClient>;
export type TrackerApi = TrackerComponents["schemas"];
export type TrackerClient = ReturnType<typeof createTrackerClient>;

const authHeaders = (token?: string): Record<string, string> =>
  token ? { Authorization: `Bearer ${token}` } : {};

/** Client for apps/auth-api: sign-in for every app; `token` for changing the password and logging out. `baseUrl` includes `/v1`. */
export function createAuthClient(baseUrl: string, token?: string) {
  return createClient<AuthPaths>({ baseUrl, headers: authHeaders(token) });
}

/** Client for apps/api (mobile app, buyer website, and every app's `GET /me`). `baseUrl` includes `/v1`. */
export function createApiClient(baseUrl: string, token?: string) {
  return createClient<ApiPaths>({ baseUrl, headers: authHeaders(token) });
}

/** Client for apps/admin-api. `baseUrl` includes `/v1`. */
export function createAdminClient(baseUrl: string, token?: string) {
  return createClient<AdminPaths>({ baseUrl, headers: authHeaders(token) });
}

/**
 * Client for apps/supplier-api. `baseUrl` includes `/v1`.
 * `supplierId` is sent as `X-Supplier-Id`: the supplier to work as, needed for staff of several suppliers.
 */
export function createSupplierClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<SupplierPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/media-api. `baseUrl` includes `/v1`.
 * `supplierId` is sent as `X-Supplier-Id` on upload routes, as with supplier-api.
 */
export function createMediaClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<MediaPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/message-api. `baseUrl` includes `/v1`.
 * With a sign-in `token`: the mobile apps record their phone for push, admins read the message log.
 * Services that send use their own `X-Service-Key` instead (auth-api calls it with fetch).
 */
export function createMessageClient(baseUrl: string, token?: string) {
  return createClient<MessagePaths>({ baseUrl, headers: authHeaders(token) });
}

/**
 * Client for apps/help-api: requests to StroyBazaar from the websites and apps, and the admin site's inbox.
 * `baseUrl` includes `/v1`. `supplierId` is sent as `X-Supplier-Id` on the supplier routes, as with supplier-api.
 */
export function createHelpClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<HelpPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/agent-api: the suppliers' assistant. `baseUrl` includes `/v1`.
 * `supplierId` is sent as `X-Supplier-Id`, as with supplier-api.
 */
export function createAgentClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<AgentPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/delivery-api: the load board for drivers, suppliers' loads, the buyer's delivery and the admin
 * pages. `baseUrl` includes `/v1`. `supplierId` is sent as `X-Supplier-Id` on the supplier routes.
 */
export function createDeliveryClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<DeliveryPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/payment-api: paying for ads and premium features through Alif, and the admin pages. `baseUrl` includes
 * `/v1`. `supplierId` is sent as `X-Supplier-Id` on the supplier routes.
 */
export function createPaymentClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<PaymentPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/**
 * Client for apps/tracker-api: following a delivery, and the driver's time and turn. `baseUrl` includes `/v1`.
 * `supplierId` is sent as `X-Supplier-Id` on the supplier routes.
 */
export function createTrackerClient(baseUrl: string, token?: string, supplierId?: string) {
  return createClient<TrackerPaths>({
    baseUrl,
    headers: { ...authHeaders(token), ...(supplierId && { "X-Supplier-Id": supplierId }) },
  });
}

/** An error response from any of the APIs, carrying the standard `{ code, message, details }` body. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** Returns `data` or throws an `ApiRequestError` for error responses. */
export async function unwrap<T>(
  request: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await request;
  if (error !== undefined || !response.ok) {
    const body = (error ?? {}) as { code?: string; message?: string; details?: Record<string, unknown> };
    throw new ApiRequestError(
      response.status,
      body.code ?? "HTTP_ERROR",
      body.message ?? response.statusText,
      body.details,
    );
  }
  return data as T;
}

export {
  normalizePhone,
  phoneRefusalMessage,
  signInCountries,
  signInStep,
  type PhoneRefusalTextKey,
  type SignInContext,
  type SignInState,
  type SignInStep,
} from "./sign-in";
export { renewIfOld, RENEW_AFTER_SECONDS, tokenAge, type Renewal } from "./session";
export { missingSpecs, specsFromFields, specsFromForm, toSubgroupField, type SpecFields, type SpecSuggestion } from "./product-specs";

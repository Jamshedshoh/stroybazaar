import "server-only";
import { createDeliveryClient, createHelpClient, createMediaClient, createPaymentClient, createSupplierClient, createTrackerClient, unwrap, type SupplierApi, type TrackerApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DELIVERY_API_URL, HELP_API_URL, MEDIA_API_URL, PAYMENT_API_URL, SUPPLIER_API_URL, TRACKER_API_URL } from "./config";
import { getActiveSupplier, getToken } from "./session";

type Me = SupplierApi["Me"];
type Supplier = NonNullable<Me["supplier"]>;

/**
 * Who is signed in: nobody; someone who is not supplier staff; staff of several suppliers who
 * hasn't chosen one yet; or staff working as one supplier.
 */
export type Viewer =
  | { status: "anonymous" }
  | { status: "no-access" }
  | { status: "choose"; user: Me["user"]; suppliers: Me["suppliers"] }
  | { status: "ok"; user: Me["user"]; supplier: Supplier; suppliers: Me["suppliers"] };

export const getViewer = cache(async (): Promise<Viewer> => {
  const token = await getToken();
  if (!token) return { status: "anonymous" };
  const chosen = await getActiveSupplier();
  let { data, error, response } = await createSupplierClient(SUPPLIER_API_URL, token, chosen).GET("/me");
  // A remembered supplier the user was since removed from: carry on as if none was chosen.
  // (Server components can't delete cookies; choosing a supplier overwrites it.)
  if (chosen && response.status === 403 && (error as { code?: string } | undefined)?.code === "NOT_STAFF_OF_SUPPLIER") {
    ({ data, error, response } = await createSupplierClient(SUPPLIER_API_URL, token).GET("/me"));
  }
  if (data) {
    return data.supplier
      ? { status: "ok", user: data.user, supplier: data.supplier, suppliers: data.suppliers }
      : { status: "choose", user: data.user, suppliers: data.suppliers };
  }
  if (response.status === 403) return { status: "no-access" };
  if (response.status === 401) return { status: "anonymous" };
  throw new Error(`supplier-api GET /me failed with ${response.status}`);
});

/** A form shown for one supplier was submitted after switching to another (e.g. in another tab). */
export class SupplierSwitchedError extends Error {
  constructor() {
    super("The supplier changed since this form was opened.");
  }
}

/**
 * apps/supplier-api client as the signed-in user, working as the supplier they chose.
 * Mutations pass `formSupplierId`, the supplier the form was shown for: if the user has since
 * switched supplier, nothing is sent, so a form never acts for a supplier it wasn't shown for.
 */
export async function supplierApi(formSupplierId?: string) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  return createSupplierClient(SUPPLIER_API_URL, await getToken(), active);
}

/** apps/media-api client, with the same supplier check as `supplierApi`. */
export async function mediaApi(formSupplierId?: string) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  return createMediaClient(MEDIA_API_URL, await getToken(), active);
}

/** apps/help-api client for the supplier's requests, with the same supplier check as `supplierApi`. */
export async function helpApi(formSupplierId?: string) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  return createHelpClient(HELP_API_URL, await getToken(), active);
}

/** apps/delivery-api client for the supplier's orders with StroyBazaar drivers, with the same supplier check as `supplierApi`. */
export async function deliveryApi(formSupplierId?: string) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  return createDeliveryClient(DELIVERY_API_URL, await getToken(), active);
}

/** Orders of one call to delivery-api, its limit. */
const DELIVERIES_AT_ONCE = 100;

/** The deliveries of these orders by order id, with the drivers asking. Null when delivery-api can't say. */
export async function getDeliveries(orderIds: string[], supplierId?: string) {
  try {
    const client = await deliveryApi(supplierId);
    const parts = Array.from({ length: Math.ceil(orderIds.length / DELIVERIES_AT_ONCE) }, (_, i) => orderIds.slice(i * DELIVERIES_AT_ONCE, (i + 1) * DELIVERIES_AT_ONCE));
    const lists = await Promise.all(parts.map((ids) => unwrap(client.GET("/supplier/deliveries", { params: { query: { orderIds: ids.join(",") } } }))));
    return new Map(lists.flat().map((delivery) => [delivery.orderId, delivery]));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** null when delivery-api can't say: the pages work without it. */
async function fromDelivery<T>(ask: (client: Awaited<ReturnType<typeof deliveryApi>>) => Promise<T>): Promise<T | null> {
  try {
    return await ask(await deliveryApi());
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** How the supplier's orders can reach buyers: covered or not, pickup, own choice of driver. */
export const getDeliverySettings = () => fromDelivery((client) => unwrap(client.GET("/supplier/delivery-settings")));
export const getOwnDrivers = () => fromDelivery((client) => unwrap(client.GET("/supplier/own-drivers")));

/** Pages and their checks hardly wait for tracker-api: they work without it. */
const READ_MS = 1500;

/** apps/tracker-api client, with the same supplier check as `supplierApi`. One that hangs never holds a page up for long. */
export async function trackerApi(formSupplierId?: string, ms = 5000) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  const client = createTrackerClient(TRACKER_API_URL, await getToken(), active);
  client.use({ onRequest: ({ request }) => new Request(request, { signal: AbortSignal.timeout(ms) }) });
  return client;
}

/** How these deliveries are going, by order id. Null when tracker-api can't say: the pages work without it. */
export async function getTracking(orderIds: string[], supplierId?: string): Promise<Map<string, TrackerApi["Tracking"]> | null> {
  if (orderIds.length === 0) return new Map();
  try {
    const client = await trackerApi(supplierId, READ_MS);
    const parts = Array.from({ length: Math.ceil(orderIds.length / DELIVERIES_AT_ONCE) }, (_, i) => orderIds.slice(i * DELIVERIES_AT_ONCE, (i + 1) * DELIVERIES_AT_ONCE));
    const lists = await Promise.all(parts.map((ids) => unwrap(client.GET("/supplier/tracking", { params: { query: { orderIds: ids.join(",") } } }))));
    return new Map(lists.flat().map(({ orderId, tracking }) => [orderId, tracking]));
  } catch (error) {
    console.error(error);
    return null;
  }
}

export async function getTrackingSettings() {
  try {
    return await unwrap((await trackerApi(undefined, READ_MS)).GET("/supplier/tracking-settings"));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** apps/payment-api client, with the same supplier check as `supplierApi`. */
export async function paymentApi(formSupplierId?: string) {
  const viewer = await getViewer();
  const active = viewer.status === "ok" ? viewer.supplier.id : undefined;
  if (formSupplierId !== undefined && formSupplierId !== active) throw new SupplierSwitchedError();
  return createPaymentClient(PAYMENT_API_URL, await getToken(), active);
}

/** null when payment-api can't say: the pages work without it. */
async function fromPayment<T>(ask: (client: Awaited<ReturnType<typeof paymentApi>>) => Promise<T>): Promise<T | null> {
  try {
    const client = await paymentApi();
    // Asked on every page: one that hangs must not hold them up.
    client.use({ onRequest: ({ request }) => new Request(request, { signal: AbortSignal.timeout(5000) }) });
    return await ask(client);
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** What can be paid for here, and how. */
export const getPaymentOptions = cache(() => fromPayment((client) => unwrap(client.GET("/supplier/payment-options"))));
/** The assistant's price, and what the supplier has of it. */
export const getAssistantOffer = cache(() => fromPayment(async (client) => (await unwrap(client.GET("/supplier/premium"))).find((offer) => offer.feature === "assistant") ?? null));
export const getPayments = () => fromPayment((client) => unwrap(client.GET("/supplier/payments")));

/** The library and the supplier's uploads, for the product form's image picker. */
export async function getImageChoices() {
  const client = await mediaApi();
  const [library, uploads] = await Promise.all([
    unwrap(client.GET("/library", { params: { query: { pageSize: 100 } } })),
    unwrap(client.GET("/uploads")),
  ]);
  return { library: library.items, uploads };
}

/** The signed-in staff member and the supplier they work as; redirects to login, choose or no-access otherwise. */
export async function requireSupplier(next = "/") {
  const viewer = await getViewer();
  if (viewer.status === "anonymous") redirect(`/login?next=${encodeURIComponent(next)}`);
  if (viewer.status === "no-access") redirect("/no-access");
  if (viewer.status === "choose") redirect(`/choose?next=${encodeURIComponent(next)}`);
  return viewer;
}

export { unwrap };

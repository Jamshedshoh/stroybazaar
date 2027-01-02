import "server-only";
import { createApiClient, createDeliveryClient, createHelpClient, createTrackerClient, unwrap, type Api, type TrackerApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { API_URL, DELIVERY_API_URL, HELP_API_URL, TRACKER_API_URL } from "./config";
import { getToken } from "./session";

/**
 * API client authenticated as the current visitor (anonymous when not signed in).
 * An expired or revoked session cookie falls back to anonymous, since the API rejects
 * a bad bearer token even on public endpoints.
 */
export async function api() {
  return createApiClient(API_URL, (await getViewer()) ? await getToken() : undefined);
}

/** The signed-in user, or null. Cached for the duration of one request. */
export const getViewer = cache(async (): Promise<Api["User"] | null> => {
  const token = await getToken();
  if (!token) return null;
  const { data } = await createApiClient(API_URL, token).GET("/me");
  return data ?? null;
});

/** The signed-in user; redirects to the login page otherwise. */
export async function requireViewer(next: string) {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer;
}

/** apps/help-api client as the signed-in buyer (Help → My requests). */
export async function helpApi() {
  return createHelpClient(HELP_API_URL, await getToken());
}

/** apps/delivery-api client as the signed-in buyer (the driver bringing an order). */
export async function deliveryApi() {
  return createDeliveryClient(DELIVERY_API_URL, await getToken());
}

/** How the delivery of the buyer's order is going; null when they pick it up or tracker-api can't say: the page works without it. */
export async function getTracking({ id, way }: Pick<Api["Order"], "id" | "way">): Promise<TrackerApi["Tracking"] | null> {
  if (way === "pickup") return null;
  try {
    const client = createTrackerClient(TRACKER_API_URL, await getToken());
    client.use({ onRequest: ({ request }) => new Request(request, { signal: AbortSignal.timeout(1500) }) });
    return await unwrap(client.GET("/buyer/orders/{orderId}/tracking", { params: { path: { orderId: id } } }));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** How orders from these suppliers can get to a buyer in the city; null when the API can't say. */
export async function getDeliveryWays(supplierIds: string[], city: Api["City"]) {
  if (supplierIds.length === 0) return [];
  try {
    return await unwrap((await api()).GET("/delivery-ways", { params: { query: { supplierIds: supplierIds.join(","), city } } }));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** Supplier id -> name, for labelling quotes and orders. */
export const getSupplierNames = cache(async () => {
  const suppliers = await unwrap((await api()).GET("/suppliers"));
  return new Map(suppliers.map((s) => [s.id, s.name]));
});

export { unwrap };

import "server-only";
import { createHash } from "node:crypto";
import { createDeliveryClient, createTrackerClient, unwrap, type DeliveryApi, type TrackerApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DELIVERY_API_URL, TRACKER_API_URL } from "./config";
import { getToken } from "./session";

/** apps/delivery-api client as the signed-in driver. */
export async function delivery() {
  return createDeliveryClient(DELIVERY_API_URL, await getToken());
}

/** Pages and their checks hardly wait for tracker-api: they work without it. */
const READ_MS = 1500;

/** apps/tracker-api client as the signed-in driver. One that hangs never holds a page or a pickup up for long. */
export async function tracker(ms = 5000) {
  const client = createTrackerClient(TRACKER_API_URL, await getToken());
  client.use({ onRequest: ({ request }) => new Request(request, { signal: AbortSignal.timeout(ms) }) });
  return client;
}

/** What buyers follow of the driver's orders, by order id; null when tracker-api can't say: orders work without it. */
export async function getTracking(): Promise<Map<string, TrackerApi["DriverTracking"]> | null> {
  try {
    return new Map((await unwrap((await tracker(READ_MS)).GET("/driver/tracking"))).map((row) => [row.orderId, row]));
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** Nobody signed in, or someone with the suppliers whose driver they are. */
export type Viewer = { signedIn: false } | { signedIn: true; me: DeliveryApi["DriverMe"] };

export const getViewer = cache(async (): Promise<Viewer> => {
  if (!(await getToken())) return { signedIn: false };
  const { data, response } = await (await delivery()).GET("/driver/me");
  if (data) return { signedIn: true, me: data };
  if (response.status === 401) return { signedIn: false };
  throw new Error(`delivery-api GET /driver/me failed with ${response.status}`);
});

/** Whoever is signed in; redirects to login. */
export async function requireViewer(next: string) {
  const viewer = await getViewer();
  if (!viewer.signedIn) redirect(`/login?next=${encodeURIComponent(next)}`);
  return viewer.me;
}

/** Someone signed in whose number a code has proved: only they see orders. */
export async function requireDriver(next: string) {
  const me = await requireViewer(next);
  if (!me.proved) redirect("/prove");
  return me;
}

/** Changes when what the page shows changes, for LiveRefresh. */
export const stampOf = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("base64url");

export { unwrap };

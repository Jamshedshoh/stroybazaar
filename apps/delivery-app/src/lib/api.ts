import "server-only";
import { createHash } from "node:crypto";
import { createDeliveryClient, unwrap, type DeliveryApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { DELIVERY_API_URL } from "./config";
import { getToken } from "./session";

/** apps/delivery-api client as the signed-in driver. */
export async function delivery() {
  return createDeliveryClient(DELIVERY_API_URL, await getToken());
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

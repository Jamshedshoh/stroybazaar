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

/** Nobody signed in, or someone signed in with their driver details (null before they apply). */
export type Viewer = { signedIn: false } | { signedIn: true; driver: DeliveryApi["Driver"] | null };

export const getViewer = cache(async (): Promise<Viewer> => {
  if (!(await getToken())) return { signedIn: false };
  const { data, response } = await (await delivery()).GET("/driver");
  if (data) return { signedIn: true, driver: data.driver };
  if (response.status === 401) return { signedIn: false };
  throw new Error(`delivery-api GET /driver failed with ${response.status}`);
});

/** The signed-in driver, whatever their status; redirects to login, or to applying first. */
export async function requireDriver(next: string) {
  const viewer = await getViewer();
  if (!viewer.signedIn) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!viewer.driver) redirect("/apply");
  return viewer.driver;
}

/** Changes when what the page shows changes, for LiveRefresh. */
export const stampOf = (data: unknown) => createHash("sha256").update(JSON.stringify(data)).digest("base64url");

export { unwrap };

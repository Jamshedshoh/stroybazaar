import "server-only";
import { createAdminClient, createAgentClient, createApiClient, createDeliveryClient, createHelpClient, createMediaClient, createMessageClient, unwrap, type Api } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { ADMIN_API_URL, AGENT_API_URL, API_URL, DELIVERY_API_URL, HELP_API_URL, MEDIA_API_URL, MESSAGE_API_URL } from "./config";
import { getToken } from "./session";

/** apps/admin-api client as the signed-in user (admin console). */
export async function admin() {
  return createAdminClient(ADMIN_API_URL, await getToken());
}

/** apps/media-api client as the signed-in user (image library and caption moderation). */
export async function media() {
  return createMediaClient(MEDIA_API_URL, await getToken());
}

/** apps/message-api client as the signed-in user (the Messages page: providers, log, prices, test sends). */
export async function messages() {
  return createMessageClient(MESSAGE_API_URL, await getToken());
}

/** apps/help-api client as the signed-in user (the Requests page). */
export async function help() {
  return createHelpClient(HELP_API_URL, await getToken());
}

/** apps/agent-api client as the signed-in user (the suppliers' assistant: its limits and cost). */
export async function assistant() {
  return createAgentClient(AGENT_API_URL, await getToken());
}

/** apps/delivery-api client as the signed-in user (drivers, vehicle sizes, prices and loads). */
export async function delivery() {
  return createDeliveryClient(DELIVERY_API_URL, await getToken());
}

export const getViewer = cache(async (): Promise<Api["User"] | null> => {
  const token = await getToken();
  if (!token) return null;
  const { data } = await createApiClient(API_URL, token).GET("/me");
  return data ?? null;
});

/** The signed-in user with one of `roles`; redirects to login or the no-access page otherwise. */
export async function requireRole(roles: Api["User"]["role"][], next = "/") {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!roles.includes(viewer.role)) redirect("/no-access");
  return viewer;
}

/** The page to land on after login. The console is for moderators only; everyone else gets the no-access page. */
export const homeFor = (role: Api["User"]["role"]) => (role === "admin" ? "/admin" : "/no-access");

export { unwrap };

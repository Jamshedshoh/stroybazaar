"use server";

import { ApiRequestError, createAuthClient, createTrackerClient, phoneRefusalMessage, signInStep, unwrap, type Api, type Auth, type DeliveryApi } from "@stroybazaar/api-client";
import { deliveryErrorText, isCity, isLocale, trackingErrorText, type RefreshCheck } from "@stroybazaar/shared";
import type { SignInState, TelegramView } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api, getTracking, deliveryApi, getDeliveryWays } from "./api";
import { CITY_COOKIE, getCity } from "./city";
import { AUTH_API_URL, TRACKER_API_URL } from "./config";
import { orderStamp } from "./format";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { clearToken, getToken, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

/** Where a sign-in has got to; shared with the form in @stroybazaar/ui. */
export type LoginState = SignInState;

async function errorMessage(error: unknown) {
  if (error instanceof ApiRequestError) {
    // A phone refused for its country or length: named in the page's language.
    const { t, locale } = await getI18n();
    const refusal = phoneRefusalMessage(error, t, locale);
    if (refusal) return refusal;
    if (error.code === "VALIDATION_ERROR") {
      const issues = (error.details?.issues ?? []) as { message?: string }[];
      return issues.map((issue) => issue.message).filter(Boolean).join(" ") || error.message;
    }
    return error.message;
  }
  console.error(error);
  return (await getI18n()).t("common.error");
}

/** delivery's refusals in the page's language, anything else as usual. */
async function deliveryMessage(error: unknown) {
  const known = error instanceof ApiRequestError ? deliveryErrorText(error.code, (await getI18n()).locale) : null;
  return known ?? (await errorMessage(error));
}

/** Only allow same-site relative redirects after login. */
const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

/**
 * Every step of the sign-in form (phone + password, first password, forgot password, sign-up),
 * chosen by the form's `intent`; redirects once signed in.
 */
export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const result = await signInStep(form, { authUrl: AUTH_API_URL, app: "buyer", allowSignUp: true, describe: errorMessage });
  if ("state" in result) return result.state;
  await finishLogin(result.session, form);
  return { step: "password" };
}

async function finishLogin(session: Auth["AuthToken"], form: FormData) {
  await setToken(session.token, session.expiresAt);
  (await cookies()).set(LOCALE_COOKIE, session.user.language, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect(safeNext(form.get("next")));
}

/** Changing the password ends other sessions, so this device keeps the new token. */
export async function changePassword(_prev: LoginState, form: FormData): Promise<LoginState> {
  try {
    const session = await unwrap(
      createAuthClient(AUTH_API_URL, await getToken()).POST("/auth/password/change", {
        body: { currentPassword: String(form.get("currentPassword") ?? ""), newPassword: String(form.get("newPassword") ?? "") },
      }),
    );
    await setToken(session.token, session.expiresAt);
  } catch (error) {
    return { step: "password", error: await errorMessage(error) };
  }
  return { step: "password", ok: true };
}

export async function logout() {
  // Ends every session of the account on auth-api; the cookie goes even if that fails.
  const token = await getToken();
  if (token) await createAuthClient(AUTH_API_URL, token).POST("/auth/logout").catch(() => undefined);
  await clearToken();
  redirect("/");
}

export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

export async function setCity(form: FormData) {
  const city = form.get("city");
  if (!isCity(city)) return;
  (await cookies()).set(CITY_COOKIE, city, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

export async function updateProfile(_prev: ActionState, form: FormData): Promise<ActionState> {
  const name = String(form.get("name") ?? "").trim();
  const language = form.get("language");
  try {
    await unwrap(
      (await api()).PATCH("/me", {
        body: { ...(name && { name }), ...(isLocale(language) && { language }) },
      }),
    );
    if (isLocale(language)) {
      (await cookies()).set(LOCALE_COOKIE, language, { path: "/", maxAge: 60 * 60 * 24 * 365 });
    }
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

/** The order goes to the buyer's chosen city, read from their cookie rather than from the client. */
/** The cart's prices as checkout will charge them, per supplier (no sign-in needed). */
export async function priceCart(lines: Api["CartPriceRequest"]["lines"]): Promise<Api["CartPricing"]> {
  return unwrap((await api()).POST("/cart/price", { body: { lines } }));
}

/**
 * Places one supplier's order. `expectedTotal` is the total the cart showed: when prices changed
 * since (a deal ended, a price moved), nothing is ordered and `pricesChanged` says so.
 */
export async function placeOrder(
  input: Omit<Api["CreateOrderRequest"], "city">,
): Promise<ActionState & { orderId?: string; pricesChanged?: boolean }> {
  try {
    const body = { ...input, city: await getCity() };
    const order = await unwrap((await api()).POST("/orders", { body }));
    revalidatePath("/orders");
    return { ok: true, orderId: order.id };
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "PRICES_CHANGED") {
      return { error: (await getI18n()).t("cart.pricesChanged"), pricesChanged: true };
    }
    return { error: await deliveryMessage(error) };
  }
}

export async function createRfq(input: Omit<Api["CreateRFQRequest"], "city">): Promise<ActionState> {
  let rfqId: string;
  try {
    const body = { ...input, city: await getCity() };
    rfqId = (await unwrap((await api()).POST("/rfqs", { body }))).id;
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  revalidatePath("/rfqs");
  redirect(`/rfqs/${rfqId}`);
}

export async function awardQuote(_prev: ActionState, form: FormData): Promise<ActionState> {
  const rfqId = String(form.get("rfqId"));
  try {
    await unwrap(
      (await api()).POST("/rfqs/{rfqId}/award", {
        params: { path: { rfqId } },
        body: { quoteId: String(form.get("quoteId")) },
      }),
    );
    revalidatePath(`/rfqs/${rfqId}`);
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function simulateQuotes(_prev: ActionState, form: FormData): Promise<ActionState> {
  const rfqId = String(form.get("rfqId"));
  try {
    await unwrap((await api()).POST("/rfqs/{rfqId}/quotes/simulate", { params: { path: { rfqId } } }));
    revalidatePath(`/rfqs/${rfqId}`);
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function confirmReceipt(_prev: ActionState, form: FormData): Promise<ActionState> {
  const orderId = String(form.get("orderId"));
  try {
    await unwrap(
      (await api()).POST("/orders/{orderId}/confirm-receipt", { params: { path: { orderId } } }),
    );
    revalidatePath(`/orders/${orderId}`);
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function submitReview(_prev: ActionState, form: FormData): Promise<ActionState> {
  const orderId = String(form.get("orderId"));
  try {
    await unwrap(
      (await api()).POST("/reviews", {
        body: {
          orderId,
          supplierId: String(form.get("supplierId")),
          rating: Number(form.get("rating")),
          comment: String(form.get("comment") ?? ""),
        },
      }),
    );
    revalidatePath(`/orders/${orderId}`);
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

/** The buyer's rating of the StroyBazaar driver who brought the order. */
/** What the buyer can pick at checkout for each supplier in their cart. */
export async function deliveryWays(supplierIds: string[]) {
  return getDeliveryWays(supplierIds.slice(0, 50), await getCity());
}

/** One step of how an order gets to its buyer; the order's page shows how it is now, also after a refusal. */
async function arrange(form: FormData, run: (client: Awaited<ReturnType<typeof deliveryApi>>, orderId: string) => Promise<unknown>): Promise<ActionState> {
  const orderId = String(form.get("orderId"));
  let error: string | undefined;
  try {
    await run(await deliveryApi(), orderId);
  } catch (caught) {
    error = await deliveryMessage(caught);
  }
  revalidatePath(`/orders/${orderId}`);
  return error ? { error } : { ok: true };
}

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

export async function changeWay(_prev: ActionState, form: FormData): Promise<ActionState> {
  const way = field(form, "way") as DeliveryApi["DeliveryWay"];
  return arrange(form, (client, orderId) =>
    unwrap(client.POST("/buyer/orders/{orderId}/way", { params: { path: { orderId } }, body: { way, deliveryAddress: field(form, "deliveryAddress") || undefined } })),
  );
}

/** The buyer's answer to the delivery price they were shown. */
export async function acceptPrice(_prev: ActionState, form: FormData): Promise<ActionState> {
  return arrange(form, (client, orderId) =>
    unwrap(client.POST("/buyer/orders/{orderId}/delivery-price/accept", { params: { path: { orderId } }, body: { price: Number(field(form, "price")) } })),
  );
}

export async function declinePrice(_prev: ActionState, form: FormData): Promise<ActionState> {
  return arrange(form, (client, orderId) =>
    unwrap(client.POST("/buyer/orders/{orderId}/delivery-price/decline", { params: { path: { orderId } }, body: { price: Number(field(form, "price")), note: field(form, "note") || undefined } })),
  );
}

export async function cancelOrder(_prev: ActionState, form: FormData): Promise<ActionState> {
  return arrange(form, (client, orderId) => unwrap(client.POST("/buyer/orders/{orderId}/cancel", { params: { path: { orderId } }, body: { reason: field(form, "reason") || undefined } })));
}

/** Does without the driver the buyer chose on the old load board. */
export async function dropDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return arrange(form, (client) => unwrap(client.POST("/buyer/loads/{loadId}/drop", { params: { path: { loadId: field(form, "loadId") } } })));
}

/** Marks where to deliver on the map, or takes the mark away (`null`). */
export async function savePlace(orderId: string, place: { lat: number; lng: number } | null): Promise<ActionState> {
  let error: string | undefined;
  try {
    const client = createTrackerClient(TRACKER_API_URL, await getToken());
    const params = { path: { orderId } };
    await unwrap(place ? client.PUT("/buyer/orders/{orderId}/place", { params, body: place }) : client.DELETE("/buyer/orders/{orderId}/place", { params }));
  } catch (caught) {
    error = (caught instanceof ApiRequestError && trackingErrorText(caught.code, (await getI18n()).locale)) || (await errorMessage(caught));
  }
  revalidatePath(`/orders/${orderId}`);
  return error ? { error } : { ok: true };
}

/** Whether the order has changed since the page was made: a price came, or the driver moved it. */
export async function checkOrder(orderId: string): Promise<RefreshCheck> {
  try {
    const order = await unwrap((await api()).GET("/orders/{orderId}", { params: { path: { orderId } } }));
    return { stamp: orderStamp(order, await getTracking(order)) };
  } catch {
    return { failed: true };
  }
}

/** The connection as the profile's Telegram section shows it, with the date in the site's language. */
async function telegramView(status: Auth["TelegramStatus"]): Promise<TelegramView> {
  const { date } = await getI18n();
  return {
    available: status.available,
    connected: status.connected,
    name: status.name,
    connectedOn: status.connectedAt ? date(status.connectedAt) : null,
  };
}

/** Sign-in codes in Telegram: the connection now (the section asks every 3 seconds while it waits); null if unknown. */
export async function telegramStatus(): Promise<TelegramView | null> {
  try {
    return await telegramView(await unwrap(createAuthClient(AUTH_API_URL, await getToken()).GET("/auth/telegram")));
  } catch {
    return null;
  }
}

/** "Connect Telegram": a one-time link to the bot, which answers in the site's language. */
export async function telegramLink(): Promise<{ url: string } | { error: string }> {
  try {
    const { locale } = await getI18n();
    const { url } = await unwrap(
      createAuthClient(AUTH_API_URL, await getToken()).POST("/auth/telegram/link", { body: { language: locale } }),
    );
    return { url };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function telegramDisconnect(): Promise<TelegramView | { error: string }> {
  try {
    return await telegramView(await unwrap(createAuthClient(AUTH_API_URL, await getToken()).POST("/auth/telegram/disconnect")));
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

"use server";

import { ApiRequestError, createAuthClient, signInStep, unwrap, type Api, type Auth } from "@stroybazaar/api-client";
import { isCity, isLocale } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api } from "./api";
import { CITY_COOKIE, getCity } from "./city";
import { AUTH_API_URL } from "./config";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { clearToken, getToken, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

/** Where a sign-in (or adding an email) has got to; shared with the form in @stroybazaar/ui. */
export type LoginState = SignInState;

async function errorMessage(error: unknown) {
  if (error instanceof ApiRequestError) {
    if (error.code === "VALIDATION_ERROR") {
      const issues = (error.details?.issues ?? []) as { message?: string }[];
      return issues.map((issue) => issue.message).filter(Boolean).join(" ") || error.message;
    }
    return error.message;
  }
  console.error(error);
  return (await getI18n()).t("common.error");
}

/** Only allow same-site relative redirects after login. */
const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

/**
 * Every step of the sign-in form (phone + password, first password, forgot password, email
 * sign-in, sign-up), chosen by the form's `intent`; redirects once signed in.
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

/** Adding email sign-in, step 1: a code to the new email (for the signed-in account). */
export async function requestEmailLink(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  try {
    await unwrap(createAuthClient(AUTH_API_URL, await getToken()).POST("/auth/email/link/request", { body: { email } }));
    return { step: "emailCode", email };
  } catch (error) {
    return { step: "email", email, error: await errorMessage(error) };
  }
}

/** Adding email sign-in, step 2: the emailed code (email sign-in then uses the account's password). */
export async function confirmEmailLink(prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? prev.email ?? "");
  try {
    await unwrap(
      createAuthClient(AUTH_API_URL, await getToken()).POST("/auth/email/link/confirm", {
        body: { email, code: String(form.get("code") ?? "").trim() },
      }),
    );
  } catch (error) {
    return { step: "emailCode", email, error: await errorMessage(error) };
  }
  revalidatePath("/", "layout");
  return { step: "emailCode", email, ok: true };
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
    return { error: await errorMessage(error) };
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
    revalidatePath("/orders");
    revalidatePath(`/orders/${orderId}`);
    return { ok: true };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function submitReview(_prev: ActionState, form: FormData): Promise<ActionState> {
  const orderId = String(form.get("orderId"));
  const supplierId = String(form.get("supplierId"));
  try {
    await unwrap(
      (await api()).POST("/reviews", {
        body: {
          orderId,
          supplierId,
          rating: Number(form.get("rating")),
          comment: String(form.get("comment") ?? ""),
        },
      }),
    );
    revalidatePath("/orders");
    revalidatePath(`/orders/${orderId}`);
    revalidatePath(`/suppliers/${supplierId}`);
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  redirect(`/suppliers/${supplierId}#reviews`);
}

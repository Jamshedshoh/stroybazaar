"use server";

import { ApiRequestError, createAuthClient, phoneRefusalMessage, signInStep, unwrap, type Auth, type TrackerApi } from "@stroybazaar/api-client";
import { deliveryErrorText, isLocale, readArrival, trackingErrorText, type RefreshCheck } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { delivery, getTracking, stampOf, tracker } from "./api";
import { AUTH_API_URL } from "./config";
import { text } from "./form";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { clearToken, getToken, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

async function errorMessage(error: unknown) {
  const { t, locale } = await getI18n();
  if (error instanceof ApiRequestError) {
    const known = phoneRefusalMessage(error, t, locale) ?? deliveryErrorText(error.code, locale) ?? trackingErrorText(error.code, locale);
    if (known) return known;
    if (error.code !== "VALIDATION_ERROR") return error.message;
  }
  console.error(error);
  return t("common.error");
}

/** Runs an API mutation, refreshes the pages, and turns errors into form state. */
async function mutate(run: () => Promise<unknown>): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    // The page may show a load someone else has changed: bring it up to date as well.
    revalidatePath("/", "layout");
    return { error: await errorMessage(error) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

// Signing in

const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

/** Every step of the sign-in and sign-up forms, chosen by the form's `intent`; redirects once signed in. */
export async function signIn(_prev: SignInState, form: FormData): Promise<SignInState> {
  const result = await signInStep(form, { authUrl: AUTH_API_URL, app: "driver", allowSignUp: true, describe: errorMessage });
  if ("state" in result) return result.state;
  await finishLogin(result.session);
  redirect(safeNext(form.get("next")));
}

async function finishLogin(session: Auth["AuthToken"]) {
  await setToken(session.token, session.expiresAt);
  const jar = await cookies();
  // A language chosen on this site stays; otherwise the account's.
  if (!isLocale(jar.get(LOCALE_COOKIE)?.value)) jar.set(LOCALE_COOKIE, session.user.language, { path: "/", maxAge: 60 * 60 * 24 * 365 });
}

/** Changing the password ends other sessions, so this device keeps the new token. */
export async function changePassword(_prev: SignInState, form: FormData): Promise<SignInState> {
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
  redirect("/login");
}

export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

// Proving the phone number

const auth = async () => createAuthClient(AUTH_API_URL, await getToken());

export async function sendProofCode(): Promise<ActionState> {
  return mutate(async () => unwrap((await auth()).POST("/auth/phone/code")));
}

export async function proveNumber(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(async () => unwrap((await auth()).POST("/auth/phone/verify", { body: { code: text(form, "code").replace(/\s/g, "") } })));
  if (result.ok) redirect("/orders");
  return result;
}

// Orders

const orderPath = (form: FormData) => ({ path: { orderId: text(form, "orderId") } });

export async function orderPickedUp(_prev: ActionState, form: FormData): Promise<ActionState> {
  const arrival = readArrival(text(form, "in"), text(form, "at"));
  // First, so the buyer's notice has the time in it. The goods go whether or not it could be saved, or has passed meanwhile.
  const timeSaved =
    !("error" in arrival) &&
    (arrival.at === null ||
      (await unwrap((await tracker()).PUT("/driver/orders/{orderId}/arrival", { params: orderPath(form), body: arrival })).then(
        () => true,
        (error: unknown) => (console.error(error), false),
      )));
  const result = await mutate(async () => unwrap((await delivery()).POST("/driver/orders/{orderId}/picked-up", { params: orderPath(form) })));
  if (result.ok && !timeSaved) redirect(`/orders/${encodeURIComponent(text(form, "orderId"))}?time=unsaved`);
  return result;
}

/** When the driver expects to arrive; the buyer sees it. */
export async function saveArrival(_prev: ActionState, form: FormData): Promise<ActionState> {
  const arrival = readArrival(text(form, "in"), text(form, "at"));
  if ("error" in arrival) return { error: trackingErrorText(arrival.error, (await getI18n()).locale) ?? undefined };
  const result = await mutate(async () => unwrap((await tracker()).PUT("/driver/orders/{orderId}/arrival", { params: orderPath(form), body: arrival })));
  // Without `?time=unsaved`.
  if (result.ok) redirect(`/orders/${encodeURIComponent(text(form, "orderId"))}`);
  return result;
}

export async function makeNext(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(async () => unwrap((await tracker()).PUT("/driver/next", { body: { orderId: text(form, "orderId") } })));
}

export async function orderDelivered(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(async () => unwrap((await delivery()).POST("/driver/orders/{orderId}/delivered", { params: orderPath(form) })));
}

// Loads from the old load board

const loadPath = (form: FormData) => ({ path: { loadId: text(form, "loadId") } });

export async function pickedUp(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(async () => unwrap((await delivery()).POST("/my-loads/{loadId}/picked-up", { params: loadPath(form) })));
}

export async function delivered(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(async () => unwrap((await delivery()).POST("/my-loads/{loadId}/delivered", { params: loadPath(form) })));
}

/** Gives a load back; it is no longer theirs to look at, so they go to the list. */
export async function giveBack(_prev: ActionState, form: FormData): Promise<ActionState> {
  const result = await mutate(async () => unwrap((await delivery()).POST("/my-loads/{loadId}/cancel", { params: loadPath(form) })));
  if (result.ok) redirect("/loads");
  return result;
}

// What LiveRefresh asks: has the page's data changed?

export async function checkOrders(): Promise<RefreshCheck> {
  const [{ data }, tracking] = await Promise.all([(await delivery()).GET("/driver/orders").catch(() => ({ data: undefined })), getTracking()]);
  return data ? { stamp: stampOf([data, tracking && [...tracking]]) } : { failed: true };
}

/** `shown` is the tracking on the page: when tracker-api can't say, it counts as unchanged, so nothing half typed is lost. */
export async function checkOrder(orderId: string, shown: TrackerApi["DriverTracking"] | undefined): Promise<RefreshCheck> {
  try {
    const [{ data, response }, tracking] = await Promise.all([(await delivery()).GET("/driver/orders/{orderId}", { params: { path: { orderId } } }), getTracking()]);
    // Given to someone else: a new stamp, so the page is rebuilt and says so.
    if (response.status === 404) return { stamp: "gone" };
    return data ? { stamp: stampOf([data, tracking ? tracking.get(orderId) : shown]) } : { failed: true };
  } catch {
    return { failed: true };
  }
}

export async function checkMyLoads(): Promise<RefreshCheck> {
  const { data } = await (await delivery()).GET("/my-loads").catch(() => ({ data: undefined }));
  return data ? { stamp: stampOf(data) } : { failed: true };
}

export async function checkMyLoad(loadId: string): Promise<RefreshCheck> {
  try {
    const { data, response } = await (await delivery()).GET("/my-loads/{loadId}", { params: { path: { loadId } } });
    // Taken back by the supplier: a new stamp, so the page is rebuilt and says so.
    if (response.status === 404) return { stamp: "gone" };
    return data ? { stamp: stampOf(data) } : { failed: true };
  } catch {
    return { failed: true };
  }
}

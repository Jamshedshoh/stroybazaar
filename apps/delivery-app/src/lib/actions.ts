"use server";

import { ApiRequestError, createAuthClient, phoneRefusalMessage, signInStep, unwrap, type Auth } from "@stroybazaar/api-client";
import { deliveryErrorText, fromTajikInput, DRIVER_PHOTOS, isCity, isLocale, type RefreshCheck } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { delivery, getViewer, stampOf } from "./api";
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
    const known = phoneRefusalMessage(error, t, locale) ?? deliveryErrorText(error.code, locale);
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

// The driver's details

/** Adds a licence or vehicle photo; the form then keeps its id. */
export async function uploadPhoto(form: FormData): Promise<{ id?: string; error?: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: (await getI18n()).t("apply.photoBroken") };
  const body = new FormData();
  body.set("file", file, "photo.jpg");
  try {
    return await unwrap((await delivery()).POST("/photos", { body: body as never, bodySerializer: () => body }));
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

export async function saveDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const cities = form.getAll("cities").filter(isCity);
  if (cities.length === 0) return { error: t("apply.citiesMissing") };
  const photos = Object.fromEntries(DRIVER_PHOTOS.map(({ field }) => [field, text(form, field)])) as Record<(typeof DRIVER_PHOTOS)[number]["field"], string>;
  if (Object.values(photos).some((id) => !id)) return { error: t("apply.photoMissing") };
  const viewer = await getViewer();
  const result = await mutate(async () =>
    unwrap(
      (await delivery()).PUT("/driver", {
        body: { name: text(form, "name"), sizeId: text(form, "sizeId"), capacityKg: Number(text(form, "capacityKg")), plate: text(form, "plate"), cities, ...photos },
      }),
    ),
  );
  // A first application, or a corrected one: the board says what happens next.
  if (result.ok && viewer.signedIn && !viewer.driver?.canTakeLoads) redirect("/board");
  return result;
}

// Loads

const loadPath = (form: FormData) => ({ path: { loadId: text(form, "loadId") } });

export async function askForLoad(_prev: ActionState, form: FormData): Promise<ActionState> {
  const arriveAt = fromTajikInput(text(form, "arriveAt"));
  if (!arriveAt) return { error: (await getI18n()).t("board.badTime") };
  return mutate(async () => unwrap((await delivery()).PUT("/board/{loadId}/request", { params: loadPath(form), body: { arriveAt } })));
}

export async function stopAsking(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(async () => unwrap((await delivery()).DELETE("/board/{loadId}/request", { params: loadPath(form) })));
}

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

export async function checkBoard(): Promise<RefreshCheck> {
  const { data } = await (await delivery()).GET("/board").catch(() => ({ data: undefined }));
  return data ? { stamp: stampOf(data) } : { failed: true };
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

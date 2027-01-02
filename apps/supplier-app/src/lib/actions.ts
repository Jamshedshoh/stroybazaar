"use server";

import {
  ApiRequestError,
  createAuthClient,
  phoneRefusalMessage,
  signInStep,
  specsFromForm,
  unwrap,
  type Auth,
  type MediaApi,
  type SupplierApi,
  type PaymentApi,
  type TrackerApi,
} from "@stroybazaar/api-client";
import { CITY_NAMES, deliveryErrorText, isCity, isLocale, parsePrice, paymentErrorText, phoneFromField, readArrival, staffErrorText, trackingErrorText, type RefreshCheck } from "@stroybazaar/shared";
import type { SignInState, TelegramView } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deliveryApi, getTracking, getViewer, mediaApi, paymentApi, supplierApi, SupplierSwitchedError, trackerApi } from "./api";
import { AUTH_API_URL } from "./config";
import { text } from "./form";
import { orderStamp } from "./format";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { clearToken, getToken, setActiveSupplier, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
  /** Labels the API refused (INVALID_SPECS) or found missing (INCOMPLETE), to mark in the form. */
  problems?: SpecProblem[];
}

export type SpecProblem = { label: string; code: string };

/** Where a sign-in has got to; shared with the form in @stroybazaar/ui. */
export type LoginState = SignInState;

async function errorMessage(error: unknown) {
  if (error instanceof SupplierSwitchedError) return (await getI18n()).t("common.supplierSwitched");
  if (error instanceof ApiRequestError) {
    // A phone refused for its country or length: named in the page's language.
    const { t, locale } = await getI18n();
    const refusal = phoneRefusalMessage(error, t, locale);
    if (refusal) return refusal;
    if (error.code === "VALIDATION_ERROR") {
      const issues = (error.details?.issues ?? []) as { path?: (string | number)[]; message?: string }[];
      return issues.map((i) => (i.path?.length ? `${i.path.join(".")}: ${i.message}` : i.message)).join(" · ") || error.message;
    }
    return error.message;
  }
  console.error(error);
  return (await getI18n()).t("common.error");
}

/** Runs an API mutation, revalidates `paths`, and turns errors into form state. */
async function mutate(paths: string[], run: () => Promise<unknown>): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  for (const path of paths) revalidatePath(path);
  return { ok: true };
}

// Auth: login codes come from the public api, which every app shares.

const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

/**
 * Every step of the sign-in form (phone + password, first password, forgot password), chosen by
 * the form's `intent`; redirects once signed in.
 */
export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const result = await signInStep(form, { authUrl: AUTH_API_URL, app: "supplier", allowSignUp: false, describe: refusalMessage });
  if ("state" in result) return result.state;
  await finishLogin(result.session, form);
  return { step: "password" };
}

// auth-api refuses accounts that aren't staff of a supplier, so no session is created.
async function refusalMessage(error: unknown) {
  if (error instanceof ApiRequestError && error.code === "NO_SUPPLIER") return (await getI18n()).t("noAccess.body");
  return errorMessage(error);
}

async function finishLogin(session: Auth["AuthToken"], form: FormData) {
  await setToken(session.token, session.expiresAt);
  (await cookies()).set(LOCALE_COOKIE, session.user.language, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  // A supplier remembered from an earlier session may belong to someone else on this device.
  await setActiveSupplier(null);
  const next = safeNext(form.get("next"));
  if (session.user.supplierIds.length > 1) redirect(`/choose?next=${encodeURIComponent(next)}`);
  redirect(next);
}

/** Works as the chosen supplier from now on (staff of several suppliers). */
export async function chooseSupplier(form: FormData) {
  const supplierId = text(form, "supplierId");
  const viewer = await getViewer();
  if (viewer.status === "anonymous") redirect("/login");
  if (viewer.status === "no-access") redirect("/no-access");
  if (!viewer.suppliers.some((s) => s.id === supplierId)) redirect("/choose");
  await setActiveSupplier(supplierId);
  revalidatePath("/", "layout");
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
  await setActiveSupplier(null);
  redirect("/login");
}

export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/", "layout");
}

// Products

/** The product fields the form sends every time; the catalog fields come from the form itself. */
export type ProductBase = Omit<SupplierApi["CreateProductRequest"], "subgroupId" | "unitId" | "specs" | "suggestions" | "classNote">;

/**
 * Creates or updates a product. `catalog` is the form when its catalog part (subgroup, unit, specs,
 * note) is new or changed; null leaves the stored catalog fields alone, so a price or stock edit of
 * an old product runs no catalog checks. Spec fields are read with the chosen subgroup's fields.
 */
export async function saveProduct(supplierId: string, productId: string | undefined, input: ProductBase, catalog: FormData | null): Promise<ActionState> {
  try {
    const client = await supplierApi(supplierId);
    let body: SupplierApi["CreateProductRequest"] = input;
    if (catalog) {
      const subgroupId = text(catalog, "subgroupId");
      const subgroup = subgroupId ? await unwrap(client.GET("/catalog/subgroups/{subgroupId}", { params: { path: { subgroupId } } })) : null;
      body = {
        ...input,
        subgroupId: subgroupId || undefined,
        unitId: text(catalog, "unitId") || undefined,
        ...(subgroup && specsFromForm(catalog, subgroup.labels)),
        classNote: subgroup?.fallback ? text(catalog, "classNote") || null : null,
      };
    }
    if (productId) {
      await unwrap(client.PATCH("/products/{productId}", { params: { path: { productId } }, body }));
    } else {
      await unwrap(client.POST("/products", { body }));
    }
  } catch (error) {
    return { error: await errorMessage(error), problems: specProblems(error) };
  }
  revalidatePath("/products");
  revalidatePath("/");
  redirect("/products");
}

function specProblems(error: unknown): SpecProblem[] | undefined {
  if (!(error instanceof ApiRequestError)) return undefined;
  if (error.code === "INVALID_SPECS") return (error.details?.problems ?? []) as SpecProblem[];
  if (error.code === "INCOMPLETE") return ((error.details?.missing ?? []) as string[]).map((label) => ({ label, code: "MISSING" }));
  return undefined;
}

/** Subgroups matching what the supplier typed, in any language; nothing for under two letters. */
export async function searchSubgroups(query: string): Promise<SupplierApi["SubgroupMatch"][]> {
  const search = query.trim();
  if (search.length < 2) return [];
  try {
    return await unwrap((await supplierApi()).GET("/catalog/subgroups", { params: { query: { search: search.slice(0, 100) } } }));
  } catch (error) {
    console.error(error);
    return [];
  }
}

/** The catalog's categories, or the groups or subgroups under one; null if that node is gone. */
export async function browseCatalog(parentId?: string): Promise<SupplierApi["SupplierCatalogNode"][] | null> {
  try {
    return await unwrap((await supplierApi()).GET("/catalog/nodes", { params: { query: { parentId } } }));
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

/** A subgroup with the fields its products are described by; null if it is gone. */
export async function loadSubgroup(subgroupId: string): Promise<SupplierApi["SupplierSubgroup"] | null> {
  try {
    return await unwrap((await supplierApi()).GET("/catalog/subgroups/{subgroupId}", { params: { path: { subgroupId } } }));
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return null;
    throw error;
  }
}

/** The units products are sold by. */
export async function loadUnits(): Promise<SupplierApi["SellUnit"][]> {
  return unwrap((await supplierApi()).GET("/units"));
}

/** Uploads an image for the supplier the form was shown for; the form then selects it. */
export async function uploadImage(supplierId: string, form: FormData): Promise<{ media?: MediaApi["Media"]; error?: string }> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: (await getI18n()).t("image.chooseFile") };
  const body = new FormData();
  body.set("file", file, file.name);
  const caption = String(form.get("caption") ?? "").trim();
  if (caption) body.set("caption", caption);
  try {
    const client = await mediaApi(supplierId);
    const media = await unwrap(client.POST("/uploads", { body: body as never, bodySerializer: () => body }));
    return { media };
  } catch (error) {
    return { error: await errorMessage(error) };
  }
}

// Settings

/** Saves the cities the supplier serves; at least one, checked here before calling the API. */
export async function saveCities(_prev: ActionState, form: FormData): Promise<ActionState> {
  const cities = form.getAll("cities").filter(isCity);
  if (cities.length === 0) return { error: (await getI18n()).t("settings.citiesRequired") };
  return mutate(["/settings", "/"], async () =>
    unwrap((await supplierApi(text(form, "supplierId"))).PUT("/me/cities", { body: { cities } })),
  );
}

// Campaigns

/** The new-campaign form: picked products (`productId`), a percent or a sale price per product. */
export async function createCampaign(_prev: ActionState, form: FormData): Promise<ActionState> {
  const kind = text(form, "kind") as SupplierApi["CampaignKind"];
  const productIds = form.getAll("productId").map(String);
  const get = (lang: string) => text(form, `title.${lang}`);
  const body: SupplierApi["CreateCampaignRequest"] = {
    title: { en: get("en"), ru: get("ru"), tj: get("tj") },
    kind,
    startsOn: text(form, "startsOn"),
    endsOn: text(form, "endsOn"),
    ...(kind === "percent" && { percent: Number(text(form, "percent")) }),
    products: productIds.map((productId) => {
      const sale = text(form, `salePrice.${productId}`);
      return kind === "fixedPrice" && sale ? { productId, salePrice: Number(sale) } : { productId };
    }),
  };
  if (!productIds.length) return { error: (await getI18n()).t("campaigns.pickProducts") };
  try {
    await unwrap((await supplierApi(text(form, "supplierId"))).POST("/campaigns", { body }));
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

/** Cancels (not started) or ends (running or paused) a campaign, as the form's `intent` says. */
export async function stopCampaign(_prev: ActionState, form: FormData): Promise<ActionState> {
  const campaignId = text(form, "campaignId");
  const path = text(form, "intent") === "end" ? "/campaigns/{campaignId}/end" : "/campaigns/{campaignId}/cancel";
  return mutate(["/campaigns", "/products"], async () =>
    unwrap((await supplierApi(text(form, "supplierId"))).POST(path, { params: { path: { campaignId } } })),
  );
}

// Sponsored spots

/** A spot's days from `from` to `to` in the ticked cities (the booking form's calendar). */
export async function spotAvailability(spotId: string, cities: string[], from: string, to: string): Promise<SupplierApi["SpotDay"][]> {
  if (!cities.length) return [];
  return unwrap((await supplierApi()).GET("/spots/{spotId}/availability", { params: { path: { spotId }, query: { cities: cities.join(","), from, to } } }));
}

/** What a booking of the spot on those days may show. */
export async function spotChoices(spotId: string, startsOn: string, endsOn: string): Promise<SupplierApi["SpotChoices"]> {
  return unwrap((await supplierApi()).GET("/spots/{spotId}/choices", { params: { path: { spotId }, query: { startsOn, endsOn } } }));
}

/** SPOT_FULL and ALREADY_BOOKED, in the supplier's language and with the days they name. */
async function bookingError(error: unknown) {
  if (!(error instanceof ApiRequestError) || (error.code !== "SPOT_FULL" && error.code !== "ALREADY_BOOKED")) return errorMessage(error);
  const { t, day, text } = await getI18n();
  if (error.code === "ALREADY_BOOKED") return t("spots.alreadyBooked", { days: ((error.details?.days ?? []) as string[]).map(day).join(", ") });
  const full = (error.details?.full ?? []) as { city: SupplierApi["City"]; day: string }[];
  return t("spots.full", { days: full.map((f) => `${day(f.day)} (${text(CITY_NAMES[f.city])})`).join(", ") });
}

export async function createBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const cities = form.getAll("city").map(String) as SupplierApi["City"][];
  const [kind, id] = text(form, "shows").split(":");
  if (!cities.length) return { error: t("spots.pickCities") };
  if (!id) return { error: t("spots.pickShows") };
  const body: SupplierApi["CreateBookingRequest"] = {
    spotId: text(form, "spotId"),
    cities,
    unit: text(form, "unit") as SupplierApi["BookingUnit"],
    count: Number(text(form, "count")),
    startsOn: text(form, "startsOn"),
    ...(kind === "campaign" ? { campaignId: id } : { productId: id }),
  };
  let made: SupplierApi["SupplierBooking"];
  try {
    made = await unwrap((await supplierApi(text(form, "supplierId"))).POST("/bookings", { body }));
  } catch (error) {
    return { error: await bookingError(error) };
  }
  revalidatePath("/spots");
  redirect(made.state === "waiting" ? `/spots#${made.id}` : "/spots");
}

export async function cancelBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookingId = text(form, "bookingId");
  return mutate(["/spots"], async () =>
    unwrap((await supplierApi(text(form, "supplierId"))).POST("/bookings/{bookingId}/cancel", { params: { path: { bookingId } } })),
  );
}

// Paying through Alif (payment-api)

/** Starts a payment and sends the person to Alif's page. */
export async function startPayment(_prev: ActionState, form: FormData): Promise<ActionState> {
  const method = text(form, "method") as PaymentApi["PayMethod"];
  const bookingId = text(form, "bookingId");
  const { t, locale } = await getI18n();
  if (!method) return { error: paymentErrorText("BAD_METHOD", locale)! };
  let url: string;
  try {
    const client = await paymentApi(text(form, "supplierId"));
    const body: PaymentApi["CreatePayment"] = bookingId ? { kind: "booking", bookingId, method, from: "web" } : { kind: "pass", feature: "assistant", method, from: "web" };
    ({ url } = await unwrap(client.POST("/supplier/payments", { body })));
  } catch (error) {
    // The booking may have run out of time, or been paid in another tab: show how it is now.
    revalidatePath("/spots");
    revalidatePath("/payments");
    const known = error instanceof ApiRequestError ? paymentErrorText(error.code, locale) : null;
    if (known || error instanceof ApiRequestError || error instanceof SupplierSwitchedError) return { error: known ?? (await errorMessage(error)) };
    console.error(error);
    return { error: t("pay.off") };
  }
  // Only Alif's page over https; the stand-in's plain address is for local work.
  if (!url.startsWith("https://") && process.env.NODE_ENV === "production") {
    console.error("payment-api gave an address that isn't https");
    return { error: t("pay.off") };
  }
  redirect(url);
}

/** Whether a payment's page still shows how the payment is. */
export async function checkPayment(supplierId: string, paymentId: string): Promise<RefreshCheck> {
  try {
    const payment = await unwrap((await paymentApi(supplierId)).GET("/supplier/payments/{paymentId}", { params: { path: { paymentId } } }));
    return { stamp: payment.status };
  } catch (error) {
    console.error(error);
    return { failed: true };
  }
}

// Quote requests

export async function submitQuote(_prev: ActionState, form: FormData): Promise<ActionState> {
  const rfqId = text(form, "rfqId");
  // Supplier-written text is stored as given, in whatever language they wrote it.
  const note = text(form, "note");
  return mutate([`/rfqs/${rfqId}`, "/rfqs", "/"], async () =>
    unwrap(
      (await supplierApi(text(form, "supplierId"))).POST("/rfqs/{rfqId}/quotes", {
        params: { path: { rfqId } },
        body: {
          total: Number(text(form, "total")),
          deliveryDays: Number(text(form, "deliveryDays")),
          note: { en: note, ru: note, tj: note },
        },
      }),
    ),
  );
}

// Orders

export async function advanceOrder(_prev: ActionState, form: FormData): Promise<ActionState> {
  const orderId = text(form, "orderId");
  const status = text(form, "status") as SupplierApi["UpdateOrderStatusRequest"]["status"];
  return mutate(["/orders", "/"], async () =>
    unwrap((await supplierApi(text(form, "supplierId"))).PATCH("/orders/{orderId}", { params: { path: { orderId } }, body: { status } })),
  );
}

// How orders reach buyers (delivery-api)

/** Like `mutate`, with delivery-api's and tracker-api's refusals in the page's language. */
async function mutateDelivery(run: () => Promise<unknown>): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    const { locale } = await getI18n();
    const known = error instanceof ApiRequestError ? (deliveryErrorText(error.code, locale) ?? trackingErrorText(error.code, locale)) : null;
    // Someone may have changed the delivery meanwhile: show how it is now.
    revalidatePath("/orders");
    return { error: known ?? (await errorMessage(error)) };
  }
  for (const path of ["/orders", "/delivery", "/"]) revalidatePath(path);
  return { ok: true };
}

const orderParams = (form: FormData) => ({ path: { orderId: text(form, "orderId") } });

/** What the buyer pays for delivery; they are told, and accept it before anything is sent. */
export async function setDeliveryPrice(_prev: ActionState, form: FormData): Promise<ActionState> {
  const price = parsePrice(text(form, "price"));
  if (price === null) return { error: (await getI18n()).t("price.bad") };
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).PUT("/supplier/orders/{orderId}/delivery-price", { params: orderParams(form), body: { price } })));
}

export async function cancelOrder(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).POST("/supplier/orders/{orderId}/cancel", { params: orderParams(form), body: { reason: text(form, "reason") } })));
}

/** Takes the order back from a driver of the old load board. */
export async function dropDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).POST("/supplier/loads/{loadId}/drop", { params: { path: { loadId: text(form, "loadId") } } })));
}

export async function saveCovered(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).PATCH("/supplier/delivery-settings", { body: { covered: form.get("covered") === "yes" } })));
}

/** The pickup address of each city on the form; an empty one is removed. */
export async function savePickups(_prev: ActionState, form: FormData): Promise<ActionState> {
  const pickups = form
    .getAll("city")
    .filter(isCity)
    .map((city) => ({ city, address: text(form, `address.${city}`), note: text(form, `note.${city}`) || null }))
    .filter((place) => place.address);
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).PATCH("/supplier/delivery-settings", { body: { pickups } })));
}

const ownDriverBody = (form: FormData) => ({ name: text(form, "name"), phone: text(form, "phone"), vehicle: text(form, "vehicle"), plate: text(form, "plate") });

export async function addOwnDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).POST("/supplier/own-drivers", { body: { ...ownDriverBody(form), checked: true } })));
}

export async function changeOwnDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () =>
    unwrap((await deliveryApi(text(form, "supplierId"))).PUT("/supplier/own-drivers/{id}", { params: { path: { id: text(form, "id") } }, body: ownDriverBody(form) })),
  );
}

export async function removeOwnDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).DELETE("/supplier/own-drivers/{id}", { params: { path: { id: text(form, "id") } } })));
}

/** Gives the order to one of the supplier's drivers, or to nobody. */
export async function sendOwnDriver(_prev: ActionState, form: FormData): Promise<ActionState> {
  const address = text(form, "pickupAddress");
  return mutateDelivery(async () =>
    unwrap(
      (await deliveryApi(text(form, "supplierId"))).PUT("/supplier/orders/{orderId}/own-driver", {
        params: orderParams(form),
        body: { ownDriverId: text(form, "ownDriverId") || null, pickup: address ? { address, note: text(form, "pickupNote") || null } : undefined },
      }),
    ),
  );
}

// What buyers see of a delivery (tracker-api)

export async function saveTracking(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () =>
    unwrap((await trackerApi(text(form, "supplierId"))).PUT("/supplier/orders/{orderId}/tracking", { params: orderParams(form), body: { on: text(form, "on") === "yes" } })),
  );
}

export async function saveArrival(_prev: ActionState, form: FormData): Promise<ActionState> {
  const arrival = readArrival(text(form, "in"), text(form, "at"));
  if ("error" in arrival) return { error: trackingErrorText(arrival.error, (await getI18n()).locale) ?? undefined };
  return mutateDelivery(async () => unwrap((await trackerApi(text(form, "supplierId"))).PUT("/supplier/orders/{orderId}/arrival", { params: orderParams(form), body: arrival })));
}

export async function saveTrackingSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await trackerApi(text(form, "supplierId"))).PUT("/supplier/tracking-settings", { body: { every: form.get("every") === "on" } })));
}

export async function markReady(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await deliveryApi(text(form, "supplierId"))).POST("/supplier/orders/{orderId}/ready", { params: orderParams(form) })));
}

export async function takeOver(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () =>
    unwrap((await deliveryApi(text(form, "supplierId"))).POST("/supplier/orders/{orderId}/take-over", { params: orderParams(form), body: { deliveryAddress: text(form, "deliveryAddress") || undefined } })),
  );
}

/** Whether the order has changed since the page was made: the buyer answered, or the driver moved it. `shown` is the tracking on the page: when tracker-api can't say, it counts as unchanged, so nothing half typed is lost. */
export async function checkOrder(supplierId: string, orderId: string, shown: TrackerApi["Tracking"] | null): Promise<RefreshCheck> {
  try {
    const [order, tracking] = await Promise.all([unwrap((await supplierApi(supplierId)).GET("/orders/{orderId}", { params: { path: { orderId } } })), getTracking([orderId], supplierId)]);
    return { stamp: orderStamp(order, tracking ? (tracking.get(orderId) ?? null) : shown) };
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

// Staff: for the supplier's masters.

async function mutateStaff(run: () => Promise<unknown>): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    // A phone refused for its country or length is named more exactly by errorMessage.
    const known = error instanceof ApiRequestError && error.code !== "COUNTRY_NOT_ALLOWED" ? staffErrorText(error.code, (await getI18n()).locale) : null;
    return { error: known ?? (await errorMessage(error)) };
  }
  // The menu too: whoever steps down loses the page.
  revalidatePath("/", "layout");
  return { ok: true };
}

const staffParams = (form: FormData) => ({ path: { userId: text(form, "userId") } });

export async function addStaff(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = { name: text(form, "name"), phone: phoneFromField(text(form, "phone"), text(form, "phoneCountry")) };
  return mutateStaff(async () => unwrap((await supplierApi(text(form, "supplierId"))).POST("/staff", { body })));
}

export async function setStaffMaster(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateStaff(async () => unwrap((await supplierApi(text(form, "supplierId"))).PATCH("/staff/{userId}", { params: staffParams(form), body: { isMaster: text(form, "isMaster") === "true" } })));
}

export async function removeStaff(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateStaff(async () => unwrap((await supplierApi(text(form, "supplierId"))).DELETE("/staff/{userId}", { params: staffParams(form) })));
}

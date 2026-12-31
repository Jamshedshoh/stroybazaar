"use server";

import {
  ApiRequestError,
  createAuthClient,
  normalizePhone,
  phoneRefusalMessage,
  signInStep,
  unwrap,
  type Admin,
  type AgentApi,
  type Auth,
  type DeliveryApi,
  type HelpApi,
  type MessageApi,
} from "@stroybazaar/api-client";
import { CITIES, deliveryErrorText, isCity, isCountryId, isLocale, paymentErrorText, phoneFromField, requestListStamp, requestStamp, type RefreshCheck } from "@stroybazaar/shared";
import type { SignInState, TelegramView } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { admin, assistant, delivery, help, homeFor, media, messages, payments } from "./api";
import { AUTH_API_URL } from "./config";
import { lines, localized, localizedOrNull, text } from "./form";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { clearToken, getToken, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
  /** Shown instead of "Saved" on success. */
  message?: string;
  /** Asks before going on: shown with a button that sends the form again with confirm=true. */
  confirm?: string;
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

// Auth

const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && value !== "/" ? value : undefined;

/**
 * Every step of the sign-in form (phone + password, first password, forgot password), chosen by
 * the form's `intent`; redirects once signed in.
 */
export async function signIn(_prev: LoginState, form: FormData): Promise<LoginState> {
  const result = await signInStep(form, { authUrl: AUTH_API_URL, app: "admin", allowSignUp: false, describe: refusalMessage });
  if ("state" in result) return result.state;
  await finishLogin(result.session, form);
  return { step: "password" };
}

// auth-api refuses accounts that aren't moderators, so no session is created.
async function refusalMessage(error: unknown) {
  if (error instanceof ApiRequestError && error.code === "NOT_A_MODERATOR") return (await getI18n()).t("noAccess.body");
  return errorMessage(error);
}

async function finishLogin(session: Auth["AuthToken"], form: FormData) {
  await setToken(session.token, session.expiresAt);
  (await cookies()).set(LOCALE_COOKIE, session.user.language, { path: "/", maxAge: 60 * 60 * 24 * 365 });
  redirect(safeNext(form.get("next")) ?? homeFor(session.user.role));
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

// Admin: suppliers

function supplierFields(form: FormData) {
  return {
    name: text(form, "name"),
    location: localized(form, "location"),
    phones: lines(form, "phones"),
    languages: form.getAll("languages").filter(isLocale),
    cities: form.getAll("cities").filter(isCity),
  };
}

export async function createSupplier(_prev: ActionState, form: FormData): Promise<ActionState> {
  let created: Admin["AdminSupplier"];
  try {
    created = await unwrap((await admin()).POST("/suppliers", { body: supplierFields(form) }));
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  revalidatePath("/admin/suppliers");
  redirect(`/admin/suppliers/${created.id}`);
}

export async function updateSupplier(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supplierId = text(form, "supplierId");
  return mutate([`/admin/suppliers/${supplierId}`, "/admin/suppliers"], async () =>
    unwrap((await admin()).PATCH("/suppliers/{supplierId}", { params: { path: { supplierId } }, body: supplierFields(form) })),
  );
}

export async function setSupplierStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supplierId = text(form, "supplierId");
  const status = text(form, "status") as Admin["SupplierStatus"];
  return mutate([`/admin/suppliers/${supplierId}`, "/admin/suppliers", "/admin"], async () =>
    unwrap((await admin()).PATCH("/suppliers/{supplierId}/status", { params: { path: { supplierId } }, body: { status } })),
  );
}

// Admin: supplier staff logins

export async function addStaff(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supplierId = text(form, "supplierId");
  const name = text(form, "name");
  return mutate([`/admin/suppliers/${supplierId}`, "/admin/users"], async () =>
    unwrap(
      (await admin()).POST("/suppliers/{supplierId}/staff", {
        params: { path: { supplierId } },
        body: { phone: phoneFromField(text(form, "phone"), text(form, "phoneCountry")), ...(name && { name }) },
      }),
    ),
  );
}

export async function removeStaff(_prev: ActionState, form: FormData): Promise<ActionState> {
  const supplierId = text(form, "supplierId");
  const userId = text(form, "userId");
  return mutate([`/admin/suppliers/${supplierId}`, "/admin/users"], async () =>
    unwrap((await admin()).DELETE("/suppliers/{supplierId}/staff/{userId}", { params: { path: { supplierId, userId } } })),
  );
}

// Admin: media library and caption moderation

const MEDIA_PATHS = ["/admin/library", "/admin/moderation"];

/** Adds an image to the library; moderators' text needs no moderation. */
export async function addLibraryImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: (await getI18n()).t("library.chooseFile") };
  const body = new FormData();
  body.set("file", file, file.name);
  for (const field of ["caption", "description", "categoryId"]) {
    if (text(form, field)) body.set(field, text(form, field));
  }
  return mutate(MEDIA_PATHS, async () =>
    unwrap((await media()).POST("/library", { body: body as never, bodySerializer: () => body })),
  );
}

/**
 * Saves an image's caption and description (and category, for library images). `decision`, from the
 * button pressed, approves or rejects; without one, a moderator's edit is approved.
 */
export async function saveMedia(_prev: ActionState, form: FormData): Promise<ActionState> {
  const mediaId = text(form, "mediaId");
  const decision = text(form, "decision");
  return mutate(MEDIA_PATHS, async () =>
    unwrap(
      (await media()).PATCH("/media/{mediaId}", {
        params: { path: { mediaId } },
        body: {
          caption: localizedOrNull(form, "caption"),
          description: localizedOrNull(form, "description"),
          ...(form.has("categoryId") && { categoryId: text(form, "categoryId") || null }),
          ...(decision === "approve" && { textStatus: "approved" as const }),
          ...(decision === "reject" && { textStatus: "rejected" as const }),
        },
      }),
    ),
  );
}

/** Deletes an image; products showing it lose it. */
export async function deleteMedia(_prev: ActionState, form: FormData): Promise<ActionState> {
  const mediaId = text(form, "mediaId");
  return mutate(MEDIA_PATHS, async () =>
    unwrap((await media()).DELETE("/media/{mediaId}", { params: { path: { mediaId } } })),
  );
}

// Admin: users

/** Switches a user's moderator role on or off. Users are multirole, so buying and staff links are unaffected. */
export async function setModerator(_prev: ActionState, form: FormData): Promise<ActionState> {
  const userId = text(form, "userId");
  const role: Admin["UserRole"] = text(form, "moderator") === "true" ? "admin" : "buyer";
  return mutate(["/admin/users", `/admin/users/${userId}`], async () =>
    unwrap((await admin()).PATCH("/users/{userId}", { params: { path: { userId } }, body: { role } })),
  );
}

// Admin: sign-in settings

/** Unchecked boxes send nothing, so a missing field means off (countries that must stay on come as hidden fields). */
export async function saveAuthSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    signUpCode: form.get("signUpCode") === "on",
    signInCode: form.get("signInCode") === "on",
    countries: form.getAll("countries").map(String).filter(isCountryId),
  };
  return mutate(["/admin/settings"], async () => unwrap((await admin()).PUT("/settings/auth", { body })));
}

/** Unchecked, the box sends nothing: empty branches hidden. */
export async function saveCatalogSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = { showEmptyBranches: form.get("showEmptyBranches") === "on" };
  return mutate(["/admin/settings"], async () => unwrap((await admin()).PUT("/settings/catalog", { body })));
}

/** The suppliers' assistant: on or off, and what it may cost, in US dollars. */
export async function saveAssistantSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    enabled: form.get("enabled") === "on",
    // The API refuses anything that isn't on its list.
    model: text(form, "model") as AgentApi["UpdateAssistantSettings"]["model"],
    dailyUsd: Number(text(form, "dailyUsd") || NaN),
    monthlyUsd: Number(text(form, "monthlyUsd") || NaN),
    userDailyTokens: Number(text(form, "userDailyTokens") || NaN),
    userFreeze: form.get("userFreeze") === "on",
  };
  return mutate(["/admin/settings"], async () => unwrap((await assistant()).PUT("/admin/settings", { body })));
}

// Admin: messages

/** The prices the message log's costs use, in TJS. */
export async function saveMessagePrices(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    smsPartPrice: Number(text(form, "smsPartPrice")),
    twilioSmsPartPrice: Number(text(form, "twilioSmsPartPrice")),
    emailPrice: Number(text(form, "emailPrice")),
  };
  return mutate(["/admin/messages"], async () => unwrap((await messages()).PUT("/admin/settings", { body })));
}

/** Which provider sends SMS from the next one on: message-api refuses one whose settings aren't complete. */
export async function switchSmsProvider(_prev: ActionState, form: FormData): Promise<ActionState> {
  const provider = text(form, "provider") as MessageApi["SmsProviderRequest"]["provider"];
  return mutate(["/admin/messages", "/admin/settings"], async () => unwrap((await messages()).PUT("/admin/sms-provider", { body: { provider } })));
}

/** The provider for numbers the main one doesn't reach; "" means none. */
export async function chooseOtherCountriesSms(_prev: ActionState, form: FormData): Promise<ActionState> {
  const provider = (text(form, "provider") || null) as MessageApi["OtherCountriesRequest"]["provider"];
  return mutate(["/admin/messages", "/admin/settings"], async () =>
    unwrap((await messages()).PUT("/admin/sms-other-countries", { body: { provider } })),
  );
}

/** A test through the channel's real provider; `to` is a phone, an email address or (push) a user id. */
export async function sendTestMessage(_prev: ActionState, form: FormData): Promise<ActionState> {
  const channel = text(form, "channel");
  const to = text(form, "to").trim();
  const message = text(form, "text");
  const body =
    channel === "email"
      ? { channel: "email" as const, email: to, text: message }
      : channel === "push"
        ? { channel: "push" as const, userId: to, text: message }
        : { channel: "sms" as const, phone: normalizePhone(to), text: message };
  const result = await mutate(["/admin/messages"], async () => unwrap((await messages()).POST("/admin/test", { body })));
  return result.ok ? { ...result, message: (await getI18n()).t("messages.testSent") } : result;
}

// Admin: promotion switches and campaigns

const FEATURE_MODES: Admin["FeatureMode"][] = ["off", "chosen", "all"];

/** Each switch the form showed (`flagKey`), its mode and its chosen suppliers; then the limits. */
export async function savePromotionSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const flags = form.getAll("flagKey").map((value) => {
    const key = String(value) as Admin["FeatureKey"];
    const mode = text(form, `mode.${key}`) as Admin["FeatureMode"];
    return {
      key,
      mode: FEATURE_MODES.includes(mode) ? mode : "off",
      supplierIds: form.getAll(`suppliers.${key}`).map(String),
    };
  });
  // The delivery card has no discount limit: left out, it stays as it is.
  const body = { flags, ...(form.has("maxDiscountPercent") && { maxDiscountPercent: Number(text(form, "maxDiscountPercent")) }) };
  return mutate(["/admin/settings", "/admin/suppliers", "/admin/campaigns"], async () =>
    unwrap((await admin()).PUT("/settings/promotion", { body })),
  );
}

// Admin: sponsored spots

const SPOT_PATHS = ["/admin/spots"];
const amount = (form: FormData, name: string) => Number(text(form, name).replace(",", "."));
const spotNumbers = (form: FormData) => ({
  places: amount(form, "places"),
  priceDay: amount(form, "priceDay"),
  priceWeek: amount(form, "priceWeek"),
  priceMonth: amount(form, "priceMonth"),
});

export async function createSpot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const placement = text(form, "placement") as Admin["SpotPlacement"];
  const categoryId = text(form, "categoryId") || undefined;
  return mutate(SPOT_PATHS, async () => unwrap((await admin()).POST("/spots", { body: { placement, categoryId, ...spotNumbers(form) } })));
}

export async function updateSpot(_prev: ActionState, form: FormData): Promise<ActionState> {
  const spotId = text(form, "spotId");
  return mutate(SPOT_PATHS, async () =>
    unwrap((await admin()).PATCH("/spots/{spotId}", { params: { path: { spotId } }, body: { ...spotNumbers(form), active: form.get("active") === "on" } })),
  );
}

export async function cancelBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  const bookingId = text(form, "bookingId");
  const reason = text(form, "reason");
  return mutate(SPOT_PATHS, async () => unwrap((await admin()).POST("/bookings/{bookingId}/cancel", { params: { path: { bookingId } }, body: { reason } })));
}

// Admin: catalog tree, icons, units and review

const LANGUAGES = ["en", "ru", "tj"] as const;
type Language = (typeof LANGUAGES)[number];
/** The flagged languages whose "Checked" box is ticked. */
const reviewed = (form: FormData) => form.getAll("reviewed").filter((l): l is Language => LANGUAGES.includes(l as Language));
/** A checkbox the form showed (marked by a hidden `<name>.shown`): true or false; undefined when not shown. */
const shownFlag = (form: FormData, name: string) => (form.has(`${name}.shown`) ? form.get(name) === "on" : undefined);
const aliases = (form: FormData) => text(form, "aliases").split(/[,\n]/).map((a) => a.trim()).filter(Boolean);

const CATALOG_PAGES = ["units", "review", "labels", "suggestions", "incomplete"].map((page) => `/admin/catalog/${page}`);
const CATALOG_PATTERNS = ["/admin/catalog/[nodeId]", "/admin/catalog/[nodeId]/labels", "/admin/catalog/labels/[labelId]"];

/** Every catalog page shows counts or names another one changes, so all of them refresh. */
function revalidateCatalog() {
  for (const path of ["/admin/catalog", ...CATALOG_PAGES]) revalidatePath(path);
  for (const pattern of CATALOG_PATTERNS) revalidatePath(pattern, "page");
}

/** Runs a catalog change, then refreshes every catalog page. */
async function mutateCatalog(run: () => Promise<unknown>): Promise<ActionState> {
  const state = await mutate([], run);
  if (state.ok) revalidateCatalog();
  return state;
}

/**
 * The icon the picker chose: an uploaded image is added to the media library and used; "" means
 * the parent's. undefined when the form had no choice (leave the icon as it is).
 */
async function chosenIcon(form: FormData): Promise<string | null | undefined> {
  const file = form.get("iconFile");
  if (file instanceof File && file.size > 0) {
    const body = new FormData();
    body.set("file", file, file.name);
    const uploaded = await unwrap((await media()).POST("/library", { body: body as never, bodySerializer: () => body }));
    return `media:${uploaded.id}`;
  }
  return form.has("icon") ? text(form, "icon") || null : undefined;
}

export async function createNode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const linkToId = text(form, "linkToId");
  return mutateCatalog(async () =>
    unwrap(
      (await admin()).POST("/catalog/nodes", {
        body: {
          id: text(form, "id"),
          parentId: text(form, "parentId") || null,
          level: text(form, "level") as Admin["CatalogLevel"],
          name: localized(form, "name"),
          ...(linkToId && { linkToId }),
        },
      }),
    ),
  );
}

/** Saves a node's names, icon, order and flags; ticked "Checked" boxes clear those languages' review flags. */
export async function saveNode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const nodeId = text(form, "nodeId");
  return mutateCatalog(async () => {
    const icon = await chosenIcon(form);
    return unwrap(
      (await admin()).PATCH("/catalog/nodes/{nodeId}", {
        params: { path: { nodeId } },
        body: {
          name: localized(form, "name"),
          ...(icon !== undefined && { icon }),
          sortOrder: Number(text(form, "sortOrder") || 0),
          reviewed: reviewed(form),
          hidden: shownFlag(form, "hidden"),
          showOnHome: shownFlag(form, "showOnHome"),
          passThrough: shownFlag(form, "passThrough"),
          fallback: shownFlag(form, "fallback"),
        },
      }),
    );
  });
}

/** Moves a node under another parent, one level up; it goes last there. */
export async function moveNode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const nodeId = text(form, "nodeId");
  return mutateCatalog(async () =>
    unwrap((await admin()).PATCH("/catalog/nodes/{nodeId}", { params: { path: { nodeId } }, body: { parentId: text(form, "parentId") } })),
  );
}

/** Deletes a node an admin made (no children, products or shortcuts), then shows its parent. */
export async function deleteNode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const nodeId = text(form, "nodeId");
  const parentId = text(form, "parentId");
  const state = await mutateCatalog(async () =>
    unwrap((await admin()).DELETE("/catalog/nodes/{nodeId}", { params: { path: { nodeId } } })),
  );
  if (state.ok) redirect(parentId ? `/admin/catalog/${parentId}` : "/admin/catalog");
  return state;
}

export async function createUnit(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/units", { body: { id: text(form, "id"), name: localized(form, "name"), aliases: aliases(form) } })),
  );
}

export async function saveUnit(_prev: ActionState, form: FormData): Promise<ActionState> {
  const unitId = text(form, "unitId");
  return mutateCatalog(async () =>
    unwrap(
      (await admin()).PATCH("/catalog/units/{unitId}", {
        params: { path: { unitId } },
        body: {
          name: localized(form, "name"),
          aliases: aliases(form),
          sortOrder: Number(text(form, "sortOrder") || 0),
          hidden: form.get("hidden") === "on",
          reviewed: reviewed(form),
        },
      }),
    ),
  );
}

/** Saves the text of any review-queue item (node, label, value or unit) and clears the ticked languages. */
export async function saveReviewText(_prev: ActionState, form: FormData): Promise<ActionState> {
  const id = text(form, "id");
  const body = { name: localized(form, "name"), reviewed: reviewed(form) };
  return mutateCatalog(async () => {
    const client = await admin();
    switch (text(form, "kind") as Admin["ReviewKind"]) {
      case "node":
        return unwrap(client.PATCH("/catalog/nodes/{nodeId}", { params: { path: { nodeId: id } }, body }));
      case "unit":
        return unwrap(client.PATCH("/catalog/units/{unitId}", { params: { path: { unitId: id } }, body }));
      case "label":
        return unwrap(client.PATCH("/catalog/labels/{labelId}", { params: { path: { labelId: id } }, body }));
      case "value":
        return unwrap(
          client.PATCH("/catalog/labels/{labelId}/values/{valueKey}", { params: { path: { labelId: text(form, "labelId"), valueKey: id } }, body }),
        );
    }
  });
}

// Admin: labels, values, type labels and suggestions

const labelFields = (form: FormData) => ({
  family: text(form, "family") as Admin["LabelFamily"],
  fieldType: text(form, "fieldType") as Admin["LabelFieldType"],
  unit: text(form, "unit") || null,
  allowSuggestions: form.get("allowSuggestions") === "on",
});

export async function createLabel(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/labels", { body: { id: text(form, "id"), name: localized(form, "name"), ...labelFields(form) } })),
  );
}

/** Saves a label; its field type only changes while no product has a value for it (the API answers 409). */
export async function saveLabel(_prev: ActionState, form: FormData): Promise<ActionState> {
  const labelId = text(form, "labelId");
  return mutateCatalog(async () =>
    unwrap(
      (await admin()).PATCH("/catalog/labels/{labelId}", {
        params: { path: { labelId } },
        body: { name: localized(form, "name"), description: localizedOrNull(form, "description"), ...labelFields(form), reviewed: reviewed(form) },
      }),
    ),
  );
}

export async function createValue(_prev: ActionState, form: FormData): Promise<ActionState> {
  const labelId = text(form, "labelId");
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/labels/{labelId}/values", { params: { path: { labelId } }, body: { key: text(form, "key"), name: localized(form, "name") } })),
  );
}

/** Renames, reorders, retires or brings back a value. A retired value stays on products but is no longer offered. */
export async function saveValue(_prev: ActionState, form: FormData): Promise<ActionState> {
  const labelId = text(form, "labelId");
  const valueKey = text(form, "valueKey");
  return mutateCatalog(async () =>
    unwrap(
      (await admin()).PATCH("/catalog/labels/{labelId}/values/{valueKey}", {
        params: { path: { labelId, valueKey } },
        body: {
          name: localized(form, "name"),
          sortOrder: Number(text(form, "sortOrder") || 0),
          status: text(form, "status") === "retired" ? "retired" : "approved",
          reviewed: reviewed(form),
        },
      }),
    ),
  );
}

/** Merges a value into another: products and product types move to it, and this one is retired. */
export async function mergeValue(_prev: ActionState, form: FormData): Promise<ActionState> {
  const labelId = text(form, "labelId");
  const valueKey = text(form, "valueKey");
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/labels/{labelId}/values/{valueKey}/merge", { params: { path: { labelId, valueKey } }, body: { into: text(form, "into") } })),
  );
}

/**
 * Adds a label to a product type or changes its rule. When products become incomplete (they stay
 * listed), the message says how many.
 */
export async function saveSubgroupLabel(_prev: ActionState, form: FormData): Promise<ActionState> {
  const subgroupId = text(form, "subgroupId");
  const labelId = text(form, "labelId");
  const requirement = text(form, "requirement") as Admin["Requirement"];
  const [conditionLabel, conditionValue] = text(form, "condition").split("=");
  const body = {
    requirement,
    // A condition only counts for a conditional label, so a leftover choice is dropped.
    condition: requirement === "conditional" && conditionLabel && conditionValue ? { label: conditionLabel, value: conditionValue } : null,
    values: form.getAll("values").map(String),
    filter: form.get("filter") === "on",
    shownOnPage: form.get("shownOnPage") === "on",
    sortOrder: Number(text(form, "sortOrder") || 0),
  };
  let newlyIncomplete = 0;
  const state = await mutateCatalog(async () => {
    ({ newlyIncomplete } = await unwrap((await admin()).PUT("/catalog/subgroups/{subgroupId}/labels/{labelId}", { params: { path: { subgroupId, labelId } }, body })));
  });
  if (!state.ok || newlyIncomplete === 0) return state;
  return { ok: true, message: (await getI18n()).t("subgroupLabels.newlyIncomplete", { n: newlyIncomplete }) };
}

/** Takes a label off a subgroup. If products have a value for it, asks first; confirming removes those values. */
export async function removeSubgroupLabel(_prev: ActionState, form: FormData): Promise<ActionState> {
  const subgroupId = text(form, "subgroupId");
  const labelId = text(form, "labelId");
  const confirm = form.get("confirm") === "true";
  try {
    await unwrap(
      (await admin()).DELETE("/catalog/subgroups/{subgroupId}/labels/{labelId}", {
        params: { path: { subgroupId, labelId }, query: confirm ? { confirm: "true" } : {} },
      }),
    );
  } catch (error) {
    if (error instanceof ApiRequestError && error.code === "LABEL_IN_USE") {
      return { confirm: (await getI18n()).t("subgroupLabels.inUse", { n: Number(error.details?.products ?? 0) }) };
    }
    return { error: await errorMessage(error) };
  }
  revalidateCatalog();
  return { ok: true };
}

/** Approves a supplier's value, optionally with a real key and checked names; everyone is offered it from now on. */
export async function approveSuggestion(_prev: ActionState, form: FormData): Promise<ActionState> {
  const valueId = text(form, "valueId");
  const key = text(form, "key");
  return mutateCatalog(async () =>
    unwrap(
      (await admin()).POST("/catalog/suggestions/{valueId}/approve", {
        params: { path: { valueId } },
        body: { ...(key && { key }), name: localized(form, "name") },
      }),
    ),
  );
}

export async function mergeSuggestion(_prev: ActionState, form: FormData): Promise<ActionState> {
  const valueId = text(form, "valueId");
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/suggestions/{valueId}/merge", { params: { path: { valueId } }, body: { into: text(form, "into") } })),
  );
}

/** Rejects a suggested value: it leaves the products that used it, and their supplier sees the reason. */
export async function rejectSuggestion(_prev: ActionState, form: FormData): Promise<ActionState> {
  const valueId = text(form, "valueId");
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/suggestions/{valueId}/reject", { params: { path: { valueId } }, body: { reason: text(form, "reason") } })),
  );
}

/** Moves a product to another subgroup, such as out of a category's "Other" subgroup. */
export async function moveProduct(_prev: ActionState, form: FormData): Promise<ActionState> {
  const productId = text(form, "productId");
  return mutateCatalog(async () =>
    unwrap((await admin()).POST("/catalog/products/{productId}/move", { params: { path: { productId } }, body: { subgroupId: text(form, "subgroupId") } })),
  );
}

// Help pages

const HELP = ["/admin/help"];
const direction = (form: FormData) => (text(form, "direction") === "down" ? "down" : "up");

/** Only the fields the form sent: the hide/show buttons send `visible` alone, the edit forms the texts. */
const visibility = (form: FormData) => (form.has("visible") ? { visible: text(form, "visible") === "true" } : {});

export async function createFaqSection(_prev: ActionState, form: FormData): Promise<ActionState> {
  const audience = text(form, "audience") === "supplier" ? "supplier" : "buyer";
  return mutate(HELP, async () => unwrap((await admin()).POST("/help/sections", { body: { audience, title: localized(form, "title") } })));
}

export async function updateFaqSection(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body: Admin["UpdateFaqSection"] = { ...visibility(form), ...(form.has("title.en") ? { title: localized(form, "title") } : {}) };
  return mutate(HELP, async () =>
    unwrap((await admin()).PATCH("/help/sections/{sectionId}", { params: { path: { sectionId: text(form, "sectionId") } }, body })),
  );
}

/** Asks first, then deletes the section and its questions. */
export async function deleteFaqSection(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (form.get("confirm") !== "true") {
    return { confirm: (await getI18n()).t("help.deleteSection", { n: Number(text(form, "entries")) || 0 }) };
  }
  return mutate(HELP, async () =>
    unwrap((await admin()).DELETE("/help/sections/{sectionId}", { params: { path: { sectionId: text(form, "sectionId") } } })),
  );
}

export async function moveFaqSection(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(HELP, async () =>
    unwrap(
      (await admin()).POST("/help/sections/{sectionId}/move", {
        params: { path: { sectionId: text(form, "sectionId") } },
        body: { direction: direction(form) },
      }),
    ),
  );
}

export async function createFaqEntry(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(HELP, async () =>
    unwrap(
      (await admin()).POST("/help/sections/{sectionId}/entries", {
        params: { path: { sectionId: text(form, "sectionId") } },
        body: { question: localized(form, "question"), answer: localized(form, "answer") },
      }),
    ),
  );
}

export async function updateFaqEntry(_prev: ActionState, form: FormData): Promise<ActionState> {
  const texts = form.has("question.en") ? { question: localized(form, "question"), answer: localized(form, "answer") } : {};
  const body: Admin["UpdateFaqEntry"] = { ...visibility(form), ...texts };
  return mutate(HELP, async () =>
    unwrap((await admin()).PATCH("/help/entries/{entryId}", { params: { path: { entryId: text(form, "entryId") } }, body })),
  );
}

/** Asks first, then deletes the question. */
export async function deleteFaqEntry(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (form.get("confirm") !== "true") return { confirm: (await getI18n()).t("help.deleteEntry") };
  return mutate(HELP, async () =>
    unwrap((await admin()).DELETE("/help/entries/{entryId}", { params: { path: { entryId: text(form, "entryId") } } })),
  );
}

export async function moveFaqEntry(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(HELP, async () =>
    unwrap(
      (await admin()).POST("/help/entries/{entryId}/move", {
        params: { path: { entryId: text(form, "entryId") } },
        body: { direction: direction(form) },
      }),
    ),
  );
}

/** Empty fields mean no link; admin-api trims them and refuses anything but https://t.me/…. */
export async function saveHelpLinks(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = {
    newsUrl: text(form, "newsUrl"),
    buyerGroupUrl: text(form, "buyerGroupUrl"),
    supplierGroupUrl: text(form, "supplierGroupUrl"),
    supportUrl: text(form, "supportUrl"),
  };
  return mutate(HELP, async () => unwrap((await admin()).PUT("/settings/help", { body })));
}

// Help requests (apps/help-api)

const REQUEST_STATUSES = ["new", "open", "waiting", "closed"] as const;
type RequestStatus = (typeof REQUEST_STATUSES)[number];
const requestStatus = (form: FormData, name: string): RequestStatus | undefined => {
  const value = text(form, name);
  return (REQUEST_STATUSES as readonly string[]).includes(value) ? (value as RequestStatus) : undefined;
};
const requestPaths = (requestId: string) => ["/admin/requests", `/admin/requests/${requestId}`];

/** Sends the reply the way the request came in; a Telegram reply that didn't arrive shows on the message. */
export async function replyToRequest(_prev: ActionState, form: FormData): Promise<ActionState> {
  const requestId = text(form, "requestId");
  const state = await mutate(requestPaths(requestId), async () =>
    unwrap(
      (await help()).POST("/admin/requests/{requestId}/messages", {
        params: { path: { requestId } },
        body: { text: text(form, "text"), status: requestStatus(form, "status") ?? "waiting" },
      }),
    ),
  );
  return state.ok ? { ok: true, message: (await getI18n()).t("requests.sent") } : state;
}

/** The Requests list's query, as the page reads it from the address. */
export type RequestListQuery = {
  group: "needs_answer" | "waiting" | "closed" | "all";
  audience?: HelpApi["HelpRequestAudience"];
  source?: HelpApi["HelpRequestSource"];
  page: number;
};

/** The current stamp of a request page, for its Refresh check; reads only. */
export async function checkRequest(requestId: string): Promise<RefreshCheck> {
  try {
    const request = await unwrap((await help()).GET("/admin/requests/{requestId}", { params: { path: { requestId } } }));
    return { stamp: requestStamp(request) };
  } catch {
    return { failed: true };
  }
}

/** The current stamp of the Requests list as the page shows it, for its Refresh check; reads only. */
export async function checkRequests(query: RequestListQuery): Promise<RefreshCheck> {
  try {
    const list = await unwrap((await help()).GET("/admin/requests", { params: { query: { ...query, pageSize: 25 } } }));
    return { stamp: requestListStamp(list.items, { ...list.counts, total: list.total }) };
  } catch {
    return { failed: true };
  }
}

/** Status and assignee; an empty assignee unassigns. */
export async function updateRequest(_prev: ActionState, form: FormData): Promise<ActionState> {
  const requestId = text(form, "requestId");
  const assigneeId = text(form, "assigneeId");
  return mutate(requestPaths(requestId), async () =>
    unwrap(
      (await help()).PATCH("/admin/requests/{requestId}", {
        params: { path: { requestId } },
        body: { status: requestStatus(form, "status"), assigneeId: assigneeId || null },
      }),
    ),
  );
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

// Payments through Alif (payment-api)

/** Like `mutate`, with payment-api's refusals in the page's language. */
const MONEY_IS_BACK = ["ALREADY_REFUNDED", "REFUNDED_TWICE"];
async function mutatePayments(run: () => Promise<unknown>, paymentId?: string): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    const known = error instanceof ApiRequestError ? paymentErrorText(error.code, (await getI18n()).locale) : null;
    // Alif, or another admin, may have changed the payment meanwhile: show how it is now.
    revalidatePath("/admin", "layout");
    // These take the refund off the list, and the message with it: it is shown on the payment's page.
    if (paymentId && error instanceof ApiRequestError && MONEY_IS_BACK.includes(error.code)) redirect(`/admin/payments/${encodeURIComponent(paymentId)}?notice=${error.code}`);
    return { error: known ?? (await errorMessage(error)) };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

const amountOf = (form: FormData, name: string) => Number(text(form, name).replace(",", "."));

export async function refundPayment(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutatePayments(async () =>
    unwrap((await payments()).POST("/admin/payments/{paymentId}/refund", { params: { path: { paymentId: text(form, "paymentId") } }, body: { amount: amountOf(form, "amount"), reason: text(form, "reason") } })),
  );
}

export async function startRefundByHand(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutatePayments(async () => unwrap((await payments()).POST("/admin/payments/{paymentId}/sending", { params: { path: { paymentId: text(form, "paymentId") } } })), text(form, "paymentId"));
}

export async function refundedByHand(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutatePayments(async () =>
    unwrap((await payments()).POST("/admin/payments/{paymentId}/refunded", { params: { path: { paymentId: text(form, "paymentId") } }, body: { reference: text(form, "reference") } })),
    text(form, "paymentId"),
  );
}

export async function savePaymentSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const on = (name: string) => form.get(name) === "on";
  return mutatePayments(async () =>
    unwrap(
      (await payments()).PUT("/admin/payment-settings", {
        body: {
          adsOn: on("adsOn"),
          premiumOn: on("premiumOn"),
          cardsOn: on("cardsOn"),
          trialDays: Number(text(form, "trialDays")),
          passUsd: amountOf(form, "passUsd"),
          prices: [{ feature: "assistant", price: amountOf(form, "price"), on: on("assistantOn") }],
        },
      }),
    ),
  );
}

export async function givePass(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutatePayments(async () =>
    unwrap((await payments()).POST("/admin/passes", { body: { supplierId: text(form, "supplierId"), feature: "assistant", days: Number(text(form, "days")) } })),
  );
}

// Delivery by independent drivers (delivery-api)

/** Like `mutate`, with delivery-api's refusals in the page's language. */
async function mutateDelivery(run: () => Promise<unknown>): Promise<ActionState> {
  try {
    await run();
  } catch (error) {
    const known = error instanceof ApiRequestError ? deliveryErrorText(error.code, (await getI18n()).locale) : null;
    return { error: known ?? (await errorMessage(error)) };
  }
  revalidatePath("/admin/delivery", "layout");
  return { ok: true };
}

export async function setDriverStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const status = text(form, "status") as DeliveryApi["DriverStatusInput"]["status"];
  return mutateDelivery(async () =>
    unwrap(
      (await delivery()).POST("/admin/drivers/{id}/status", {
        params: { path: { id: text(form, "driverId") } },
        body: { status, reason: text(form, "reason") || undefined, seen: text(form, "seen") || undefined },
      }),
    ),
  );
}

export async function setVehicleTest(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () =>
    unwrap(
      (await delivery()).POST("/admin/drivers/{id}/vehicle", {
        params: { path: { id: text(form, "driverId") } },
        body: {
          result: text(form, "result") as DeliveryApi["VehicleTestInput"]["result"],
          validUntil: text(form, "validUntil") || undefined,
          note: text(form, "note") || undefined,
          seen: text(form, "seen") || undefined,
        },
      }),
    ),
  );
}

const sizeFields = (form: FormData) => ({
  name: localized(form, "name"),
  maxKg: Number(text(form, "maxKg")),
  position: Number(text(form, "position")),
  active: form.get("active") === "on",
});

export async function createVehicleSize(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutateDelivery(async () => unwrap((await delivery()).POST("/admin/sizes", { body: sizeFields(form) })));
}

/** Saves a size and its price in each city; a city left empty no longer offers it. */
export async function saveVehicleSize(_prev: ActionState, form: FormData): Promise<ActionState> {
  const params = { path: { id: text(form, "sizeId") } };
  const prices = CITIES.flatMap((city) => {
    const amount = text(form, `price.${city}`).replace(",", ".");
    return amount ? [{ city, amount: Number(amount) }] : [];
  });
  if (prices.some((price) => !(price.amount > 0))) return { error: (await getI18n()).t("delivery.badPrice") };
  return mutateDelivery(async () => {
    const client = await delivery();
    await unwrap(client.PUT("/admin/sizes/{id}/prices", { params, body: { prices } }));
    await unwrap(client.PATCH("/admin/sizes/{id}", { params, body: sizeFields(form) }));
  });
}

export async function correctLoad(_prev: ActionState, form: FormData): Promise<ActionState> {
  const status = text(form, "status") === "delivered" ? ("delivered" as const) : ("cancelled" as const);
  return mutateDelivery(async () =>
    unwrap((await delivery()).POST("/admin/loads/{id}/correct", { params: { path: { id: text(form, "loadId") } }, body: { status, reason: text(form, "reason") } })),
  );
}

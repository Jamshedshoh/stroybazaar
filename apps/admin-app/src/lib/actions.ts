"use server";

import { ApiRequestError, createAuthClient, normalizePhone, signInStep, unwrap, type Admin, type Auth } from "@stroybazaar/api-client";
import { isCity, isLocale } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { admin, homeFor, media } from "./api";
import { AUTH_API_URL } from "./config";
import { lines, localized, localizedOrNull, text } from "./form";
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
 * Every step of the sign-in form (phone + password, first password, forgot password, email
 * sign-in), chosen by the form's `intent`; redirects once signed in.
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
        body: { phone: normalizePhone(text(form, "phone")), ...(name && { name }) },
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

/** Unchecked boxes send nothing, so a missing field means off. */
export async function saveAuthSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const body = { signUpCode: form.get("signUpCode") === "on", signInCode: form.get("signInCode") === "on" };
  return mutate(["/admin/settings"], async () => unwrap((await admin()).PUT("/settings/auth", { body })));
}

// Admin: catalog tree, icons, units and review

const LANGUAGES = ["en", "ru", "tj"] as const;
type Language = (typeof LANGUAGES)[number];
/** The flagged languages whose "Checked" box is ticked. */
const reviewed = (form: FormData) => form.getAll("reviewed").filter((l): l is Language => LANGUAGES.includes(l as Language));
/** A checkbox the form showed (marked by a hidden `<name>.shown`): true or false; undefined when not shown. */
const shownFlag = (form: FormData, name: string) => (form.has(`${name}.shown`) ? form.get(name) === "on" : undefined);
const aliases = (form: FormData) => text(form, "aliases").split(/[,\n]/).map((a) => a.trim()).filter(Boolean);

/** Runs a catalog change, then refreshes every catalog page. */
async function mutateCatalog(run: () => Promise<unknown>): Promise<ActionState> {
  const state = await mutate([], run);
  if (state.ok) {
    for (const path of ["/admin/catalog", "/admin/catalog/units", "/admin/catalog/review"]) revalidatePath(path);
    revalidatePath("/admin/catalog/[nodeId]", "page");
  }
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

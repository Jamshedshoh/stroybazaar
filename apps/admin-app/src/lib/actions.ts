"use server";

import { ApiRequestError, createAuthClient, unwrap, type Admin, type Auth } from "@stroybazaar/api-client";
import { isCity, isLocale } from "@stroybazaar/shared";
import type { SignInState } from "@stroybazaar/ui";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { admin, homeFor, media } from "./api";
import { AUTH_API_URL } from "./config";
import { lines, localized, localizedOrNull, text } from "./form";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { normalizePhone } from "./phone";
import { clearToken, setToken } from "./session";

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

export async function requestOtp(_prev: LoginState, form: FormData): Promise<LoginState> {
  const phone = normalizePhone(text(form, "phone"));
  try {
    await unwrap(createAuthClient(AUTH_API_URL).POST("/auth/otp/request", { body: { phone } }));
    return { step: "code", phone };
  } catch (error) {
    return { step: "phone", phone, error: await errorMessage(error) };
  }
}

export async function verifyOtp(prev: LoginState, form: FormData): Promise<LoginState> {
  const phone = text(form, "phone") || prev.phone || "";
  let session: Auth["AuthToken"];
  try {
    session = await unwrap(
      createAuthClient(AUTH_API_URL).POST("/auth/otp/verify", { body: { phone, code: text(form, "code"), app: "admin" } }),
    );
  } catch (error) {
    return { step: "code", phone, error: await refusalMessage(error) };
  }
  await finishLogin(session, form);
  return { step: "code", phone };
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

/** Email sign-in, step 1: auth-api checks the password, then emails a code. */
export async function requestEmailCode(_prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  try {
    await unwrap(
      createAuthClient(AUTH_API_URL).POST("/auth/email/request", { body: { email, password: String(form.get("password") ?? "") } }),
    );
    return { step: "emailCode", email };
  } catch (error) {
    return { step: "email", email, error: await errorMessage(error) };
  }
}

/** Email sign-in, step 2: the emailed code. */
export async function verifyEmailCode(prev: LoginState, form: FormData): Promise<LoginState> {
  const email = String(form.get("email") ?? prev.email ?? "");
  let session: Auth["AuthToken"];
  try {
    session = await unwrap(
      createAuthClient(AUTH_API_URL).POST("/auth/email/verify", {
        body: { email, code: String(form.get("code") ?? "").trim(), app: "admin" },
      }),
    );
  } catch (error) {
    return { step: "emailCode", email, error: await refusalMessage(error) };
  }
  await finishLogin(session, form);
  return { step: "emailCode", email };
}

export async function logout() {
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

// Admin: categories

export async function createCategory(_prev: ActionState, form: FormData): Promise<ActionState> {
  return mutate(["/admin/categories"], async () =>
    unwrap(
      (await admin()).POST("/categories", {
        body: {
          id: text(form, "id"),
          name: localized(form, "name"),
          icon: text(form, "icon") || "box",
          sortOrder: Number(text(form, "sortOrder") || 0),
        },
      }),
    ),
  );
}

export async function updateCategory(_prev: ActionState, form: FormData): Promise<ActionState> {
  const categoryId = text(form, "categoryId");
  return mutate(["/admin/categories"], async () =>
    unwrap(
      (await admin()).PATCH("/categories/{categoryId}", {
        params: { path: { categoryId } },
        body: { name: localized(form, "name"), icon: text(form, "icon"), sortOrder: Number(text(form, "sortOrder") || 0) },
      }),
    ),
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

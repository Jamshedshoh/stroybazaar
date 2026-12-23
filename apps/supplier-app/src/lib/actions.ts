"use server";

import { ApiRequestError, createAuthClient, unwrap, type Auth, type MediaApi, type SupplierApi } from "@stroybazaar/api-client";
import { isCity, isLocale } from "@stroybazaar/shared";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getViewer, mediaApi, supplierApi, SupplierSwitchedError } from "./api";
import { AUTH_API_URL } from "./config";
import { text } from "./form";
import { getI18n, LOCALE_COOKIE } from "./i18n";
import { normalizePhone } from "./phone";
import { clearToken, setActiveSupplier, setToken } from "./session";

export interface ActionState {
  ok?: boolean;
  error?: string;
}

export interface LoginState extends ActionState {
  step: "phone" | "code";
  phone?: string;
}

async function errorMessage(error: unknown) {
  if (error instanceof SupplierSwitchedError) return (await getI18n()).t("common.supplierSwitched");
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

// Auth: login codes come from the public api, which every app shares.

const safeNext = (value: FormDataEntryValue | null) =>
  typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : "/";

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
      createAuthClient(AUTH_API_URL).POST("/auth/otp/verify", {
        body: { phone, code: text(form, "code"), app: "supplier" },
      }),
    );
  } catch (error) {
    // auth-api refuses numbers that aren't staff of a supplier, so no session is created.
    if (error instanceof ApiRequestError && error.code === "NO_SUPPLIER") {
      return { step: "code", phone, error: (await getI18n()).t("noAccess.body") };
    }
    return { step: "code", phone, error: await errorMessage(error) };
  }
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

export async function logout() {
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

export async function saveProduct(
  supplierId: string,
  productId: string | undefined,
  input: SupplierApi["CreateProductRequest"],
): Promise<ActionState> {
  try {
    const client = await supplierApi(supplierId);
    if (productId) {
      await unwrap(client.PATCH("/products/{productId}", { params: { path: { productId } }, body: input }));
    } else {
      await unwrap(client.POST("/products", { body: input }));
    }
  } catch (error) {
    return { error: await errorMessage(error) };
  }
  revalidatePath("/products");
  revalidatePath("/");
  redirect("/products");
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

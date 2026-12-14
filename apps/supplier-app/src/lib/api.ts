import "server-only";
import { createSupplierClient, unwrap, type SupplierApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SUPPLIER_API_URL } from "./config";
import { getToken } from "./session";

/** apps/supplier-api client as the signed-in user. */
export async function supplierApi() {
  return createSupplierClient(SUPPLIER_API_URL, await getToken());
}

type Me = SupplierApi["Me"];
type Viewer = { status: "anonymous" } | { status: "no-access" } | ({ status: "ok" } & Me & { supplier: NonNullable<Me["supplier"]> });

/** Who is signed in: nobody, someone who is not supplier staff, or a supplier's staff member. */
export const getViewer = cache(async (): Promise<Viewer> => {
  const token = await getToken();
  if (!token) return { status: "anonymous" };
  const { data, response } = await createSupplierClient(SUPPLIER_API_URL, token).GET("/me");
  // Choosing among several suppliers comes with the choose page; until then no chosen supplier means no access.
  if (data) return data.supplier ? { status: "ok", ...data, supplier: data.supplier } : { status: "no-access" };
  if (response.status === 403) return { status: "no-access" };
  if (response.status === 401) return { status: "anonymous" };
  throw new Error(`supplier-api GET /me failed with ${response.status}`);
});

/** The signed-in staff member and their supplier; redirects to login or the no-access page otherwise. */
export async function requireSupplier(next = "/") {
  const viewer = await getViewer();
  if (viewer.status === "anonymous") redirect(`/login?next=${encodeURIComponent(next)}`);
  if (viewer.status === "no-access") redirect("/no-access");
  return viewer;
}

export { unwrap };

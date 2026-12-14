import "server-only";
import { createSupplierClient, unwrap, type SupplierApi } from "@stroybazaar/api-client";
import { redirect } from "next/navigation";
import { cache } from "react";
import { SUPPLIER_API_URL } from "./config";
import { getActiveSupplier, getToken } from "./session";

type Me = SupplierApi["Me"];
type Supplier = NonNullable<Me["supplier"]>;

/**
 * Who is signed in: nobody; someone who is not supplier staff; staff of several suppliers who
 * hasn't chosen one yet; or staff working as one supplier.
 */
export type Viewer =
  | { status: "anonymous" }
  | { status: "no-access" }
  | { status: "choose"; user: Me["user"]; suppliers: Me["suppliers"] }
  | { status: "ok"; user: Me["user"]; supplier: Supplier; suppliers: Me["suppliers"] };

export const getViewer = cache(async (): Promise<Viewer> => {
  const token = await getToken();
  if (!token) return { status: "anonymous" };
  const chosen = await getActiveSupplier();
  let { data, error, response } = await createSupplierClient(SUPPLIER_API_URL, token, chosen).GET("/me");
  // A remembered supplier the user was since removed from: carry on as if none was chosen.
  // (Server components can't delete cookies; choosing a supplier overwrites it.)
  if (chosen && response.status === 403 && (error as { code?: string } | undefined)?.code === "NOT_STAFF_OF_SUPPLIER") {
    ({ data, error, response } = await createSupplierClient(SUPPLIER_API_URL, token).GET("/me"));
  }
  if (data) {
    return data.supplier
      ? { status: "ok", user: data.user, supplier: data.supplier, suppliers: data.suppliers }
      : { status: "choose", user: data.user, suppliers: data.suppliers };
  }
  if (response.status === 403) return { status: "no-access" };
  if (response.status === 401) return { status: "anonymous" };
  throw new Error(`supplier-api GET /me failed with ${response.status}`);
});

/** apps/supplier-api client as the signed-in user, working as the supplier they chose. */
export async function supplierApi() {
  const viewer = await getViewer();
  return createSupplierClient(SUPPLIER_API_URL, await getToken(), viewer.status === "ok" ? viewer.supplier.id : undefined);
}

/** The signed-in staff member and the supplier they work as; redirects to login, choose or no-access otherwise. */
export async function requireSupplier(next = "/") {
  const viewer = await getViewer();
  if (viewer.status === "anonymous") redirect(`/login?next=${encodeURIComponent(next)}`);
  if (viewer.status === "no-access") redirect("/no-access");
  if (viewer.status === "choose") redirect(`/choose?next=${encodeURIComponent(next)}`);
  return viewer;
}

export { unwrap };

import { prisma } from "@stroybazaar/db";
import { conflict, forbidden, z, type AuthUser } from "@stroybazaar/server";

const notLinked = () => forbidden("Your account is not linked to a supplier.", "NO_SUPPLIER");

/** Which supplier the request works as. Required only for staff of two or more suppliers. */
export const SupplierHeader = z.object({
  "x-supplier-id": z
    .string()
    .optional()
    .openapi({
      description:
        "The supplier to work as. Needed when the user is staff of two or more suppliers (409 `SUPPLIER_REQUIRED` without it); must be one of theirs (403 `NOT_STAFF_OF_SUPPLIER`).",
    }),
});
export type SupplierHeaders = z.infer<typeof SupplierHeader>;

/**
 * The supplier the request works as, or null when the user has several and none is chosen.
 * Memberships are loaded on every request, so a removed membership stops working at once.
 */
export function activeSupplierId(user: AuthUser, headers?: SupplierHeaders): string | null {
  if (user.supplierIds.length === 0) throw notLinked();
  const chosen = headers?.["x-supplier-id"];
  if (chosen) {
    if (!user.supplierIds.includes(chosen)) {
      throw forbidden("You are not staff of this supplier.", "NOT_STAFF_OF_SUPPLIER");
    }
    return chosen;
  }
  return user.supplierIds.length === 1 ? user.supplierIds[0]! : null;
}

/** The id of the supplier the signed-in staff member works as. Every route is scoped to it. */
export function supplierIdOf(user: AuthUser, headers?: SupplierHeaders) {
  const id = activeSupplierId(user, headers);
  if (!id) throw conflict("SUPPLIER_REQUIRED", "You are staff of several suppliers; choose one with X-Supplier-Id.");
  return id;
}

/** The supplier record the signed-in staff member works as. */
export async function supplierOf(user: AuthUser, headers?: SupplierHeaders) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierIdOf(user, headers) } });
  if (!supplier) throw notLinked();
  return supplier;
}

import { prisma } from "@stroybazaar/db";
import { notLinked, supplierIdOf, type AuthUser, type SupplierHeaders } from "@stroybazaar/server";

export { activeSupplierId, SupplierHeader, supplierIdOf, type SupplierHeaders } from "@stroybazaar/server";

/** The supplier record the signed-in staff member works as. */
export async function supplierOf(user: AuthUser, headers?: SupplierHeaders) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierIdOf(user, headers) } });
  if (!supplier) throw notLinked();
  return supplier;
}

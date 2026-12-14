import { prisma } from "@stroybazaar/db";
import { forbidden, type AuthUser } from "@stroybazaar/server";

const notLinked = () => forbidden("Your account is not linked to a supplier.", "NO_SUPPLIER");

/** The id of the supplier the signed-in staff member works as. Every route is scoped to it. */
export function supplierIdOf(user: AuthUser) {
  const [first] = user.supplierIds;
  if (!first) throw notLinked();
  return first;
}

/** The signed-in user's supplier record. */
export async function supplierOf(user: AuthUser) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierIdOf(user) } });
  if (!supplier) throw notLinked();
  return supplier;
}

import { forbidden, type AuthUser } from "@stroybazaar/server";

/** The supplier the user is staff of. Staff status is the supplier link, not a role. */
export function requireSupplierId(user: AuthUser): string {
  if (!user.supplierId) throw forbidden("Your account is not linked to a supplier.", "NO_SUPPLIER");
  return user.supplierId;
}

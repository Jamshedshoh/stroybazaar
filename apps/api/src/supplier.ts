import { forbidden, type AuthUser } from "@stroybazaar/server";

/** The supplier the user acts for. Staff status is a supplier membership, not a role. */
export function requireSupplierId(user: AuthUser): string {
  const [first] = user.supplierIds;
  if (!first) throw forbidden("Your account is not linked to a supplier.", "NO_SUPPLIER");
  return first;
}

/** Whether the user is staff of `supplierId`. */
export const isStaffOf = (user: AuthUser, supplierId: string) => user.supplierIds.includes(supplierId);

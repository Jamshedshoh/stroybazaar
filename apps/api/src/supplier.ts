import { forbidden, unprocessable, type AuthUser } from "@stroybazaar/server";

/**
 * The supplier the user acts for. Staff status is a supplier membership, not a role.
 * `supplierId` must be one of theirs; it may be left out only by staff of exactly one supplier.
 */
export function requireSupplierId(user: AuthUser, supplierId?: string): string {
  requireStaff(user);
  if (supplierId) {
    if (!isStaffOf(user, supplierId)) throw forbidden("You are not staff of this supplier.", "NOT_STAFF_OF_SUPPLIER");
    return supplierId;
  }
  if (user.supplierIds.length > 1) {
    throw unprocessable("SUPPLIER_REQUIRED", "You are staff of several suppliers; say which one with supplierId.");
  }
  return user.supplierIds[0]!;
}

/** Throws 403 `NO_SUPPLIER` unless the user is staff of at least one supplier. */
export function requireStaff(user: AuthUser) {
  if (user.supplierIds.length === 0) throw forbidden("Your account is not linked to a supplier.", "NO_SUPPLIER");
}

/** Whether the user is staff of `supplierId`. */
export const isStaffOf = (user: AuthUser, supplierId: string) => user.supplierIds.includes(supplierId);

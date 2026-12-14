import "server-only";
import { cookies } from "next/headers";

// Separate name from app and admin-app: cookies on localhost are shared across ports.
const SESSION_COOKIE = "sb_supplier_session";

export async function getToken() {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function setToken(token: string, expiresAt: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearToken() {
  (await cookies()).delete(SESSION_COOKIE);
}

// The supplier a staff member of several suppliers is working as. The API checks membership on every request.
const SUPPLIER_COOKIE = "sb_supplier_id";

export async function getActiveSupplier() {
  return (await cookies()).get(SUPPLIER_COOKIE)?.value;
}

/** Remembers the chosen supplier, or forgets it with null. Only callable from server actions. */
export async function setActiveSupplier(supplierId: string | null) {
  const jar = await cookies();
  if (!supplierId) {
    jar.delete(SUPPLIER_COOKIE);
    return;
  }
  jar.set(SUPPLIER_COOKIE, supplierId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

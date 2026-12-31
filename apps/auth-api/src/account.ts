import { prisma } from "@stroybazaar/db";
import { forbidden } from "@stroybazaar/server";

export type LoginApp = "buyer" | "supplier" | "admin" | "driver";

export const membershipsInclude = {
  memberships: { select: { supplierId: true }, orderBy: { createdAt: "asc" } },
} as const;

type UserRow = {
  id: string;
  phone: string;
  name: string | null;
  role: "buyer" | "admin";
  language: "en" | "ru" | "tj";
  tokenVersion: number;
  memberships: { supplierId: string }[];
};

/** Supplier logins need a supplier link and admin logins a moderator; buyer and driver logins anyone (anyone can apply to drive; delivery-api checks the rest). */
export function checkAppAccess(user: UserRow | null, app: LoginApp, who: string) {
  if (app === "supplier" && !user?.memberships.length) {
    console.warn(`[auth] supplier app login refused ${who}`);
    throw forbidden("This number is not staff of a supplier.", "NO_SUPPLIER");
  }
  if (app === "admin" && user?.role !== "admin") {
    console.warn(`[auth] admin app login refused ${who}`);
    throw forbidden("This number is not a moderator.", "NOT_A_MODERATOR");
  }
}

/** The account as login responses show it. */
export const serializeUser = (user: UserRow) => ({
  id: user.id,
  phone: user.phone,
  role: user.role,
  name: user.name,
  language: user.language,
  supplierIds: user.memberships.map((m) => m.supplierId),
});

/** Records that an SMS code just proved the account's phone; the first proof is kept. */
export async function markPhoneVerified(userId: string) {
  await prisma.user.updateMany({ where: { id: userId, phoneVerifiedAt: null }, data: { phoneVerifiedAt: new Date() } });
}

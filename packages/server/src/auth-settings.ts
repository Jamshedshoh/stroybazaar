import { prisma } from "@stroybazaar/db";

/** The sign-in switches admins set in admin-app (one row, id 1). */
export interface AuthSettingsValues {
  /** New buyers prove the phone with an SMS code; accounts that never did get one code at sign-in. */
  signUpCode: boolean;
  /** Every phone sign-in needs an SMS code after the password. */
  signInCode: boolean;
  updatedAt: Date | null;
  updatedById: string | null;
}

const DEFAULTS = { signUpCode: true, signInCode: false } as const;

/** The current switches, read fresh on every call so a change applies at once. Never writes. */
export async function loadAuthSettings(): Promise<AuthSettingsValues> {
  const row = await prisma.authSettings.findUnique({ where: { id: 1 } });
  if (!row) return { ...DEFAULTS, updatedAt: null, updatedById: null };
  return { signUpCode: row.signUpCode, signInCode: row.signInCode, updatedAt: row.updatedAt, updatedById: row.updatedById };
}

/** Saves both switches and the admin who changed them. */
export async function saveAuthSettings(
  values: { signUpCode: boolean; signInCode: boolean },
  adminId: string,
): Promise<AuthSettingsValues> {
  const data = { ...values, updatedById: adminId };
  const row = await prisma.authSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } });
  return { signUpCode: row.signUpCode, signInCode: row.signInCode, updatedAt: row.updatedAt, updatedById: row.updatedById };
}

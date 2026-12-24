import { prisma } from "@stroybazaar/db";
import { ApiError } from "@stroybazaar/server";
import { checkPassword } from "./password";

export const MAX_FAILED_LOGINS = 5;
export const LOCK_SECONDS = 15 * 60;

interface PasswordAccount {
  id: string;
  passwordHash: string | null;
  failedLogins: number;
  lockedUntil: Date | null;
}

/**
 * Checks an account's password (phone or email sign-in, or a password change), counting wrong
 * ones: the 5th in a row locks password sign-in for 15 minutes. While locked the answer is
 * 429 `ACCOUNT_LOCKED` whether or not the password is right, so guessing can't continue.
 * Unknown accounts (`null`) take the same time and return false.
 */
export async function checkAccountPassword(account: PasswordAccount | null, password: string): Promise<boolean> {
  if (account?.lockedUntil && account.lockedUntil > new Date()) {
    const retryAfter = Math.ceil((account.lockedUntil.getTime() - Date.now()) / 1000);
    throw new ApiError(429, "ACCOUNT_LOCKED", "Too many wrong passwords. Try again later or reset your password.", {
      retryAfter,
    });
  }
  const ok = await checkPassword(password, account?.passwordHash ?? null);
  if (!account || !account.passwordHash) return false;
  if (ok) {
    if (account.failedLogins > 0 || account.lockedUntil) {
      await prisma.user.update({ where: { id: account.id }, data: { failedLogins: 0, lockedUntil: null } });
    }
    return true;
  }
  const { failedLogins } = await prisma.user.update({
    where: { id: account.id },
    data: { failedLogins: { increment: 1 } },
    select: { failedLogins: true },
  });
  if (failedLogins >= MAX_FAILED_LOGINS) {
    await prisma.user.update({
      where: { id: account.id },
      data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_SECONDS * 1000) },
    });
    console.warn(`[auth] account locked user=${account.id}`);
  }
  return false;
}

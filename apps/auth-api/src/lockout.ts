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

const locked = (lockedUntil: Date | null) =>
  new ApiError(429, "ACCOUNT_LOCKED", "Too many wrong passwords. Try again later or reset your password.", {
    retryAfter: Math.max(1, Math.ceil(((lockedUntil?.getTime() ?? Date.now() + LOCK_SECONDS * 1000) - Date.now()) / 1000)),
  });

/**
 * Checks an account's password (phone or email sign-in, or a password change), counting wrong
 * ones: the 5th in a row locks password sign-in for 15 minutes. While locked the answer is
 * 429 `ACCOUNT_LOCKED` whether or not the password is right, so guessing can't continue.
 * Unknown accounts (`null`) take the same time and return false.
 *
 * Each attempt reserves one of the 5 tries in a single conditional update before the password is
 * checked, so parallel requests can't check more than 5 passwords per lock period.
 */
export async function checkAccountPassword(account: PasswordAccount | null, password: string): Promise<boolean> {
  if (!account?.passwordHash) {
    await checkPassword(password, null);
    return false;
  }
  const notLocked = { OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }] };
  const reserved = await prisma.user.updateMany({
    where: { id: account.id, failedLogins: { lt: MAX_FAILED_LOGINS }, ...notLocked },
    data: { failedLogins: { increment: 1 } },
  });
  if (reserved.count === 0) {
    const current = await prisma.user.findUnique({ where: { id: account.id }, select: { lockedUntil: true } });
    throw locked(current?.lockedUntil ?? null);
  }

  if (await checkPassword(password, account.passwordHash)) {
    // Never undoes a lock set meanwhile by other wrong guesses.
    await prisma.user.updateMany({ where: { id: account.id, ...notLocked }, data: { failedLogins: 0, lockedUntil: null } });
    return true;
  }
  const lockedNow = await prisma.user.updateMany({
    where: { id: account.id, failedLogins: { gte: MAX_FAILED_LOGINS }, ...notLocked },
    data: { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_SECONDS * 1000) },
  });
  if (lockedNow.count > 0) console.warn(`[auth] account locked user=${account.id}`);
  return false;
}

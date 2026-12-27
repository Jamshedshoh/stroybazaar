import { unprocessable } from "@stroybazaar/server";
import { passwordProblem } from "@stroybazaar/shared";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number, options: object) => Promise<Buffer>;

// scrypt with Node's defaults raised to N=2^15; stored as scrypt$N$r$p$salt$hash (base64).
const N = 2 ** 15;
const R = 8;
const P = 1;
const KEY_LENGTH = 64;
const MAX_MEM = 64 * 1024 * 1024;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r: R, p: P, maxmem: MAX_MEM });
  return ["scrypt", N, R, P, salt.toString("base64"), hash.toString("base64")].join("$");
}

// Checked against when there is no account, so an unknown phone takes as long as a wrong password.
const DUMMY = `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(KEY_LENGTH).toString("base64")}`;

/** Whether `password` matches `stored`; false (after the same work) when there is no stored hash. */
export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const [scheme, n, r, p, salt, hash] = (stored ?? DUMMY).split("$");
  if (scheme !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password.normalize("NFKC"), Buffer.from(salt, "base64"), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAX_MEM,
  });
  return timingSafeEqual(actual, expected) && stored !== null;
}

const WEAK_PASSWORD = {
  short: "The password needs at least 12 characters.",
  special: "The password needs at least one special character, such as ! ? - # or @.",
} as const;

/** 422 `WEAK_PASSWORD` (with `details.reason`) unless the password follows the shared rule. */
export function assertStrongPassword(password: string) {
  const problem = passwordProblem(password);
  if (problem) throw unprocessable("WEAK_PASSWORD", WEAK_PASSWORD[problem], { reason: problem });
}

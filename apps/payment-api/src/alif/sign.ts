import { createHmac, timingSafeEqual } from "node:crypto";

const hmac = (key: string, message: string) => createHmac("sha256", key).update(message).digest("hex");

/** Every signature uses this, made from the terminal's password, which is itself never sent. */
export const signingKey = (terminalId: string, password: string) => hmac(terminalId, password);
/** The parts in Alif's order, joined without anything between them. */
export const sign = (key: string, ...parts: string[]) => hmac(key, parts.join(""));

/** Compared in constant time. */
export function sameSignature(given: unknown, expected: string): boolean {
  if (typeof given !== "string" || given.length !== expected.length) return false;
  const [a, b] = [Buffer.from(given), Buffer.from(expected)];
  return a.length === b.length && timingSafeEqual(a, b);
}

// One-time links that connect a Telegram chat to the account that asked for one: auth-api makes them
// (`t.me/<bot>?start=<token>`), help-api's bot uses them up. Only the token's hash is stored.
import { createHash, randomBytes } from "node:crypto";

/** A link works for 10 minutes. */
export const TELEGRAM_LINK_TTL_SECONDS = 600;

/** 32 characters of base64url: within Telegram's start payload (64 of `A-Za-z0-9_-`), 192 random bits. */
export function newTelegramLinkToken(): string {
  return randomBytes(24).toString("base64url");
}

/** What is stored and looked up: the token's SHA-256, in hex. */
export function telegramLinkHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

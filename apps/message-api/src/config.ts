// Which provider each channel uses, and their settings, from the environment. Credentials live only here:
// errors name the settings that are needed, never their values.
import { consoleEmail, consolePush, consoleSms } from "./providers/console";
import type { EmailProvider, Providers, PushProvider, SmsProvider } from "./providers/types";

type Env = Record<string, string | undefined>;

const choice = (env: Env, variable: string) => env[variable]?.trim() || "console";

/** The settings `required` for `variable=value`; throws naming all of them when any is missing. */
export function settings(env: Env, variable: string, value: string, required: string[]): Record<string, string> {
  if (required.some((name) => !env[name]?.trim())) throw new Error(`${variable}=${value} needs ${required.join(", ")}`);
  return Object.fromEntries(required.map((name) => [name, env[name]!.trim()]));
}

function smsProvider(env: Env, _fetchImpl: typeof fetch): SmsProvider {
  const value = choice(env, "SMS_PROVIDER");
  if (value === "console") return consoleSms;
  throw new Error(`Unknown SMS_PROVIDER "${value}"`);
}

function emailProvider(env: Env): EmailProvider {
  const value = choice(env, "EMAIL_PROVIDER");
  if (value === "console") return consoleEmail;
  throw new Error(`Unknown EMAIL_PROVIDER "${value}"`);
}

function pushProvider(env: Env, _fetchImpl: typeof fetch): PushProvider {
  const value = choice(env, "PUSH_PROVIDER");
  if (value === "console") return consolePush;
  throw new Error(`Unknown PUSH_PROVIDER "${value}"`);
}

/** The provider of each channel: `console` unless SMS_PROVIDER, EMAIL_PROVIDER or PUSH_PROVIDER names another. */
export function readProviders(env: Env = process.env, fetchImpl: typeof fetch = fetch): Providers {
  return { sms: smsProvider(env, fetchImpl), email: emailProvider(env), push: pushProvider(env, fetchImpl) };
}

/**
 * Service keys from MESSAGE_API_KEYS (`auth-api=<key>,other=<key>`), as key → the calling service's name.
 * One key per service: the log shows who sent each message, and a leaked key is replaced on its own.
 */
export function readServiceKeys(env: Env = process.env): Map<string, string> {
  const keys = new Map<string, string>();
  for (const entry of (env.MESSAGE_API_KEYS ?? "").split(",")) {
    const at = entry.indexOf("=");
    const name = entry.slice(0, at).trim();
    const key = entry.slice(at + 1).trim();
    if (at > 0 && name && key) keys.set(key, name);
  }
  return keys;
}

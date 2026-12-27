// Which provider each channel uses, and their settings, from the environment. Credentials live only here:
// errors name the settings that are needed, never their values.
import { consoleEmail, consolePush, consoleSms } from "./providers/console";
import { createExpoPush } from "./providers/expo";
import { createOsonSms } from "./providers/osonsms";
import { createSmtp } from "./providers/smtp";
import { createTelnyxSms } from "./providers/telnyx";
import { createTwilioSms } from "./providers/twilio";
import type { EmailProvider, Providers, PushProvider, SmsProvider } from "./providers/types";

type Env = Record<string, string | undefined>;

const choice = (env: Env, variable: string) => env[variable]?.trim() || "console";

/** The settings `required` for `variable=value`; throws naming all of them when any is missing. */
export function settings<K extends string>(env: Env, variable: string, value: string, required: K[]): Record<K, string> {
  if (required.some((name) => !env[name]?.trim())) throw new Error(`${variable}=${value} needs ${required.join(", ")}`);
  return Object.fromEntries(required.map((name) => [name, env[name]!.trim()])) as Record<K, string>;
}

function smsProvider(env: Env, fetchImpl: typeof fetch): SmsProvider {
  const value = choice(env, "SMS_PROVIDER");
  if (value === "console") return consoleSms;
  if (value === "osonsms") {
    const s = settings(env, "SMS_PROVIDER", value, ["OSONSMS_LOGIN", "OSONSMS_TOKEN", "OSONSMS_SENDER"]);
    return createOsonSms({ login: s.OSONSMS_LOGIN, token: s.OSONSMS_TOKEN, sender: s.OSONSMS_SENDER }, fetchImpl);
  }
  if (value === "twilio") {
    const s = settings(env, "SMS_PROVIDER", value, ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"]);
    return createTwilioSms({ accountSid: s.TWILIO_ACCOUNT_SID, authToken: s.TWILIO_AUTH_TOKEN, from: s.TWILIO_FROM }, fetchImpl);
  }
  if (value === "telnyx") {
    const s = settings(env, "SMS_PROVIDER", value, ["TELNYX_API_KEY", "TELNYX_FROM"]);
    const messagingProfileId = env.TELNYX_MESSAGING_PROFILE_ID?.trim() || undefined;
    // Telnyx sends from a sender name only through a messaging profile.
    if (!s.TELNYX_FROM.startsWith("+") && !messagingProfileId) {
      throw new Error("TELNYX_FROM is a sender name: it needs TELNYX_MESSAGING_PROFILE_ID");
    }
    return createTelnyxSms({ apiKey: s.TELNYX_API_KEY, from: s.TELNYX_FROM, messagingProfileId }, fetchImpl);
  }
  throw new Error(`Unknown SMS_PROVIDER "${value}"`);
}

function emailProvider(env: Env): EmailProvider {
  const value = choice(env, "EMAIL_PROVIDER");
  if (value === "console") return consoleEmail;
  if (value === "smtp") {
    const s = settings(env, "EMAIL_PROVIDER", value, ["SMTP_HOST", "SMTP_PORT", "EMAIL_FROM"]);
    const port = Number(s.SMTP_PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("SMTP_PORT must be a port number, e.g. 465 or 587");
    return createSmtp({
      host: s.SMTP_HOST,
      port,
      secure: env.SMTP_SECURE?.trim() === "true",
      user: env.SMTP_USER?.trim() || undefined,
      password: env.SMTP_PASSWORD || undefined,
      from: s.EMAIL_FROM,
    });
  }
  throw new Error(`Unknown EMAIL_PROVIDER "${value}"`);
}

function pushProvider(env: Env, fetchImpl: typeof fetch): PushProvider {
  const value = choice(env, "PUSH_PROVIDER");
  if (value === "console") return consolePush;
  if (value === "expo") return createExpoPush({ accessToken: env.EXPO_ACCESS_TOKEN?.trim() || undefined }, fetchImpl);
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

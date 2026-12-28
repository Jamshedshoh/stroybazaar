// Which provider each channel uses, and their settings, from the environment. Credentials live only here:
// errors name the settings that are needed, never their values.
import { consoleEmail, consolePush, consoleSms } from "./providers/console";
import { createExpoPush } from "./providers/expo";
import { createOsonSms } from "./providers/osonsms";
import { createSmtp } from "./providers/smtp";
import { notConfiguredTelegram, telegramProvider } from "./providers/telegram";
import { createTelnyxSms } from "./providers/telnyx";
import { createTwilioSms } from "./providers/twilio";
import { createTwilioVerify } from "./providers/twilio-verify";
import {
  SMS_PROVIDER_NAMES,
  type EmailProvider,
  type Providers,
  type PushProvider,
  type SmsOption,
  type SmsProvider,
  type SmsProviderName,
  type TelegramProvider,
} from "./providers/types";

type Env = Record<string, string | undefined>;

const choice = (env: Env, variable: string) => env[variable]?.trim() || "console";

/** The settings `required` for `variable=value`; throws naming all of them when any is missing. */
export function settings<K extends string>(env: Env, variable: string, value: string, required: K[]): Record<K, string> {
  if (required.some((name) => !env[name]?.trim())) throw new Error(`${variable}=${value} needs ${required.join(", ")}`);
  return Object.fromEntries(required.map((name) => [name, env[name]!.trim()])) as Record<K, string>;
}

const read = (env: Env, name: string) => env[name]?.trim() ?? "";

/** Twilio signs in with an API key (both halves) as soon as either half is set, else with the auth token. */
const twilioUsesApiKey = (env: Env) => Boolean(read(env, "TWILIO_API_KEY") || read(env, "TWILIO_API_SECRET"));

/** The settings provider `name` needs. */
function smsSettings(name: SmsProviderName, env: Env): string[] {
  if (name === "osonsms") return ["OSONSMS_LOGIN", "OSONSMS_TOKEN", "OSONSMS_SENDER"];
  if (name === "telnyx") return ["TELNYX_API_KEY", "TELNYX_FROM"];
  return twilioUsesApiKey(env)
    ? ["TWILIO_ACCOUNT_SID", "TWILIO_API_KEY", "TWILIO_API_SECRET", "TWILIO_FROM"]
    : ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"];
}
const SENDER_NAME_NEEDS_PROFILE = "TELNYX_MESSAGING_PROFILE_ID";

function buildSms(name: SmsProviderName, env: Env, fetchImpl: typeof fetch): SmsProvider {
  if (name === "osonsms") {
    return createOsonSms({ login: read(env, "OSONSMS_LOGIN"), token: read(env, "OSONSMS_TOKEN"), sender: read(env, "OSONSMS_SENDER") }, fetchImpl);
  }
  if (name === "twilio") {
    const accountSid = read(env, "TWILIO_ACCOUNT_SID");
    const login = twilioUsesApiKey(env)
      ? { accountSid, apiKey: read(env, "TWILIO_API_KEY"), apiSecret: read(env, "TWILIO_API_SECRET") }
      : { accountSid, authToken: read(env, "TWILIO_AUTH_TOKEN") };
    const sms = createTwilioSms({ ...login, from: read(env, "TWILIO_FROM") }, fetchImpl);
    // Optional: with a Verify service, one-time codes go through Twilio Verify (send.ts).
    const serviceSid = read(env, "TWILIO_VERIFY_SERVICE_SID");
    return serviceSid ? { ...sms, verify: createTwilioVerify({ ...login, serviceSid }) } : sms;
  }
  return createTelnyxSms(
    { apiKey: read(env, "TELNYX_API_KEY"), from: read(env, "TELNYX_FROM"), messagingProfileId: read(env, "TELNYX_MESSAGING_PROFILE_ID") || undefined },
    fetchImpl,
  );
}

/**
 * Every SMS provider admins can switch to: built when its settings are complete, else listed with the names of the
 * settings it lacks (never their values). An incomplete one stops nothing unless SMS_PROVIDER names it.
 */
function smsOptions(env: Env, fetchImpl: typeof fetch): SmsOption[] {
  return SMS_PROVIDER_NAMES.map((name) => {
    const missing = smsSettings(name, env).filter((setting) => !read(env, setting));
    // Telnyx sends from a sender name only through a messaging profile.
    if (name === "telnyx" && missing.length === 0 && !read(env, "TELNYX_FROM").startsWith("+") && !read(env, SENDER_NAME_NEEDS_PROFILE)) {
      missing.push(SENDER_NAME_NEEDS_PROFILE);
    }
    return { name, missing, provider: missing.length === 0 ? buildSms(name, env, fetchImpl) : null };
  });
}

/** SMS_PROVIDER's provider: the console, or one of `options`, which must then be ready. */
function smsProvider(env: Env, options: SmsOption[]): SmsProvider {
  const value = choice(env, "SMS_PROVIDER");
  if (value === "console") return consoleSms;
  const option = options.find((o) => o.name === value);
  if (!option) throw new Error(`Unknown SMS_PROVIDER "${value}"`);
  if (option.provider) return option.provider;
  if (option.missing.length === 1 && option.missing[0] === SENDER_NAME_NEEDS_PROFILE) {
    throw new Error(`TELNYX_FROM is a sender name: it needs ${SENDER_NAME_NEEDS_PROFILE}`);
  }
  throw new Error(`SMS_PROVIDER=${value} needs ${smsSettings(option.name, env).join(", ")}`);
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

/** The bot, when TELEGRAM_BOT_TOKEN is set (help-api's bot: the same token). TELEGRAM_API_URL stands in Telegram for local checks. */
function telegramProviderFor(env: Env, fetchImpl: typeof fetch): TelegramProvider {
  const token = read(env, "TELEGRAM_BOT_TOKEN");
  return token ? telegramProvider(token, fetchImpl, read(env, "TELEGRAM_API_URL") || undefined) : notConfiguredTelegram;
}

/**
 * The provider of each channel: `console` unless SMS_PROVIDER, EMAIL_PROVIDER or PUSH_PROVIDER names another.
 * Telegram has no console: without TELEGRAM_BOT_TOKEN its sends fail, and auth-api sends codes by SMS instead.
 */
export function readProviders(env: Env = process.env, fetchImpl: typeof fetch = fetch): Providers {
  const options = smsOptions(env, fetchImpl);
  return {
    sms: smsProvider(env, options),
    smsOptions: options,
    email: emailProvider(env),
    push: pushProvider(env, fetchImpl),
    telegram: telegramProviderFor(env, fetchImpl),
  };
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

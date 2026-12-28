// Twilio (twilio.com), a backup SMS provider switched to by hand (SMS_PROVIDER=twilio) when OsonSMS is down.
// REST API 2010-04-01: https://www.twilio.com/docs/messaging/api/message-resource. Authenticated (HTTP Basic) with an
// API key and its secret when they are set, as Twilio advises, else with the Account SID and Auth Token.
//
// Twilio's Messages docs give no idempotency key, so a send is retried only when Twilio says it did not take it
// (HTTP 429, code 20429: "aren't processed and are safe to retry"). A timeout, a lost connection, a 5xx or an
// answer that isn't JSON may come after the SMS went out: never retried, and timeouts and lost connections
// still count as "may have been sent", so auth-api keeps the code.
import { ProviderError, type DeliveryState, type SmsProvider } from "./types";

/** How message-api signs in to a Twilio account: an API key (SK…) and its secret when given, else the auth token. */
export type TwilioLogin = {
  accountSid: string;
  /** Secrets: only ever sent in the Authorization header, or handed to the twilio package. */
  authToken?: string;
  apiKey?: string;
  apiSecret?: string;
};

/** The username and password of `login`'s HTTP Basic auth. */
export const credentialsOf = (login: TwilioLogin) =>
  login.apiKey && login.apiSecret ? { username: login.apiKey, password: login.apiSecret } : { username: login.accountSid, password: login.authToken ?? "" };

export type TwilioSettings = TwilioLogin & {
  /** A Twilio number of the account (+1...) or a sender name (at most 11 letters and digits). */
  from: string;
  baseUrl?: string;
};

const TIMEOUT_MS = 12_000;
const TOO_MANY_REQUESTS = 20429;
const E164 = /^\+[1-9]\d{6,14}$/;

const DELIVERY_STATES: Record<string, DeliveryState> = {
  delivered: "delivered",
  undelivered: "undelivered",
  failed: "undelivered",
  canceled: "undelivered",
};

type TwilioError = { code?: number | string; message?: string };

export function createTwilioSms(settings: TwilioSettings, fetchImpl: typeof fetch = fetch): SmsProvider {
  const base = `${(settings.baseUrl ?? "https://api.twilio.com").replace(/\/+$/, "")}/2010-04-01/Accounts/${encodeURIComponent(settings.accountSid)}`;
  const { username, password } = credentialsOf(settings);
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`;

  /** `path` under the account, with `form` POSTed when given; the parsed JSON of a 2xx answer, else a ProviderError. */
  async function call(path: string, form?: Record<string, string>): Promise<Record<string, unknown>> {
    // fetch's own errors, and a body that broke off after Twilio answered: the SMS may have gone out.
    const unreachable = (error: unknown) => {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      return timedOut
        ? new ProviderError("TIMEOUT", `Twilio didn't answer within ${TIMEOUT_MS / 1000} s.`, false)
        : new ProviderError("NETWORK_ERROR", `Twilio couldn't be reached: ${error instanceof Error ? error.message : String(error)}`, false);
    };
    let res: Response;
    try {
      res = await fetchImpl(`${base}/${path}`, {
        method: form ? "POST" : "GET",
        headers: {
          Authorization: authorization,
          Accept: "application/json",
          ...(form && { "Content-Type": "application/x-www-form-urlencoded" }),
        },
        body: form && new URLSearchParams(form).toString(),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw unreachable(error);
    }
    let text: string;
    try {
      text = await res.text();
    } catch (error) {
      throw unreachable(error);
    }
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (!body || typeof body !== "object") throw new ProviderError("BAD_RESPONSE", `Twilio answered HTTP ${res.status} without JSON.`, false);
    if (!res.ok) {
      const error = body as TwilioError;
      const code = error.code === undefined || error.code === null ? `HTTP_${res.status}` : String(error.code);
      const retriable = res.status === 429 || Number(error.code) === TOO_MANY_REQUESTS;
      throw new ProviderError(code, error.message?.trim() || `Twilio answered HTTP ${res.status}.`, retriable);
    }
    return body as Record<string, unknown>;
  }

  return {
    name: "twilio",
    serves: (phone) => E164.test(phone),

    async send(m) {
      const body = await call("Messages.json", { To: m.phone, From: settings.from, Body: m.text });
      const parts = Number(body.num_segments);
      return {
        providerMessageId: typeof body.sid === "string" ? body.sid : null,
        parts: Number.isInteger(parts) && parts > 0 ? parts : 1,
      };
    },

    async status(providerMessageId) {
      const body = await call(`Messages/${encodeURIComponent(providerMessageId)}.json`);
      return DELIVERY_STATES[String(body.status ?? "")] ?? "sent";
    },

    async balance() {
      const body = await call("Balance.json");
      const amount = Number(body.balance);
      if (!Number.isFinite(amount) || typeof body.currency !== "string") {
        throw new ProviderError("BAD_RESPONSE", "Twilio gave no balance.", false);
      }
      return { amount, currency: body.currency };
    },
  };
}

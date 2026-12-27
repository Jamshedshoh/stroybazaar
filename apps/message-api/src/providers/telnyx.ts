// Telnyx (telnyx.com), a backup SMS provider switched to by hand (SMS_PROVIDER=telnyx) when OsonSMS is down.
// API v2: https://developers.telnyx.com/api/messaging/send-message. Bearer API key.
//
// Every send carries `Idempotency-Key: <message-api's message id>`: Telnyx replays a successful answer to the
// same key for 24 hours, so a retry after a timeout or a lost connection returns the first send instead of
// sending again. Those are left to send.ts's retry; so are 429, 500, 503 and answers that aren't JSON.
// A 409 (code 10036) means the first attempt is still being processed: it may yet go out (IN_PROGRESS).
//
// Account steps: Level 2 verification (needed for a sender name), the sender name on the messaging profile,
// and Tajikistan in the profile's allowed destinations (else error 40309).
import { ProviderError, type DeliveryState, type SmsProvider } from "./types";

export type TelnyxSettings = {
  /** Only ever sent in the Authorization header. */
  apiKey: string;
  /** A number of the account (+1...) or a sender name, which needs `messagingProfileId`. */
  from: string;
  messagingProfileId?: string;
  baseUrl?: string;
};

const TIMEOUT_MS = 12_000;
const E164 = /^\+[1-9]\d{6,14}$/;
const RETRIABLE_STATUSES = new Set([409, 429, 500, 503]);
const STILL_PROCESSING = "10036";

// Telnyx's docs list two sets of states (the API's and the detail records'); this covers both.
const DELIVERY_STATES: Record<string, DeliveryState> = {
  delivered: "delivered",
  read: "delivered",
  delivery_failed: "undelivered",
  sending_failed: "undelivered",
  expired: "undelivered",
  failed: "undelivered",
  gw_timeout: "undelivered",
  dlr_timeout: "undelivered",
};

type TelnyxError = { code?: string | number; title?: string; detail?: string };

export function createTelnyxSms(settings: TelnyxSettings, fetchImpl: typeof fetch = fetch): SmsProvider {
  const base = `${(settings.baseUrl ?? "https://api.telnyx.com").replace(/\/+$/, "")}/v2`;

  /**
   * `path`, with `json` POSTed when given; the `data` of a 2xx answer, else a ProviderError. fetch's own errors
   * (timeouts, lost connections) pass through: send.ts retries them under the same Idempotency-Key.
   */
  async function call(path: string, json?: Record<string, string>, idempotencyKey?: string): Promise<Record<string, unknown>> {
    const res = await fetchImpl(`${base}/${path}`, {
      method: json ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${settings.apiKey}`,
        Accept: "application/json",
        ...(json && { "Content-Type": "application/json" }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body: json && JSON.stringify(json),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // A body that breaks off is fetch's error too: retried under the same Idempotency-Key.
    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (!body || typeof body !== "object") throw new ProviderError("BAD_RESPONSE", `Telnyx answered HTTP ${res.status} without JSON.`, true);
    if (!res.ok) {
      const error: TelnyxError = (body as { errors?: TelnyxError[] }).errors?.[0] ?? {};
      const raw = error.code === undefined || error.code === null ? `HTTP_${res.status}` : String(error.code);
      const code = res.status === 409 && raw === STILL_PROCESSING ? "IN_PROGRESS" : raw;
      const message = error.detail?.trim() || error.title?.trim() || `Telnyx answered HTTP ${res.status}.`;
      throw new ProviderError(code, message, RETRIABLE_STATUSES.has(res.status));
    }
    const data = (body as { data?: unknown }).data;
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  }

  return {
    name: "telnyx",
    serves: (phone) => E164.test(phone),

    async send(m) {
      const data = await call(
        "messages",
        { from: settings.from, to: m.phone, text: m.text, ...(settings.messagingProfileId && { messaging_profile_id: settings.messagingProfileId }) },
        m.id,
      );
      const parts = Number(data.parts);
      return {
        providerMessageId: typeof data.id === "string" ? data.id : null,
        parts: Number.isInteger(parts) && parts > 0 ? parts : 1,
      };
    },

    async status(providerMessageId) {
      const data = await call(`messages/${encodeURIComponent(providerMessageId)}`);
      const to = Array.isArray(data.to) ? (data.to[0] as { status?: unknown } | undefined) : undefined;
      return DELIVERY_STATES[String(to?.status ?? "")] ?? "sent";
    },

    async balance() {
      const data = await call("balance");
      const amount = Number(data.balance);
      if (!Number.isFinite(amount) || typeof data.currency !== "string") {
        throw new ProviderError("BAD_RESPONSE", "Telnyx gave no balance.", true);
      }
      return { amount, currency: data.currency };
    },
  };
}

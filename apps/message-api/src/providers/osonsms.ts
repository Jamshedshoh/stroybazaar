// OsonSMS (osonsms.com), SMS to Tajik numbers: protocol 2.0.2, Bearer token. Docs:
// https://osonsms.com/docs/sms-api-documentation.pdf. Requests come only from IPs on OsonSMS's allow list (error 114).
import { randomUUID } from "node:crypto";
import { ProviderError, type DeliveryState, type SmsProvider } from "./types";

export type OsonSmsSettings = {
  login: string;
  /** The Bearer token from the OsonSMS account; only ever sent in the Authorization header. */
  token: string;
  /** The registered sender name ("from"). */
  sender: string;
  baseUrl?: string;
};

const TIMEOUT_MS = 12_000;

// Errors that may pass on a second try with the same txn_id: 109 and 112 (OsonSMS's own trouble), 113 (no connection
// to the SMS center). The rest (bad login or token, sender, IP not allowed, no balance, blocked) need someone to act.
const RETRIABLE_CODES = new Set([109, 112, 113]);
const DUPLICATE_TXN_ID = 108;

const DELIVERY_STATES: Record<string, DeliveryState> = {
  DELIVERED: "delivered",
  UNDELIVERABLE: "undelivered",
  EXPIRED: "undelivered",
  REJECTED: "undelivered",
  DELETED: "undelivered",
  ENROUTE: "sent",
  ACCEPTED: "sent",
  UNKNOWN: "sent",
};

type OsonError = { code?: number | string; msg?: string; error_type?: string };

export function createOsonSms(settings: OsonSmsSettings, fetchImpl: typeof fetch = fetch): SmsProvider {
  const baseUrl = (settings.baseUrl ?? "https://api.osonsms.com").replace(/\/+$/, "");

  /** GETs `path` with `params`, the login and the token; the parsed JSON body of a 2xx answer, else a ProviderError. */
  async function call(path: string, params: Record<string, string>): Promise<{ status: number; body: Record<string, unknown> }> {
    const url = new URL(`${baseUrl}/${path}`);
    for (const [name, value] of Object.entries({ login: settings.login, ...params })) url.searchParams.set(name, value);
    const res = await fetchImpl(url, {
      headers: { Authorization: `Bearer ${settings.token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (!body || typeof body !== "object") {
      throw new ProviderError("BAD_RESPONSE", `OsonSMS answered HTTP ${res.status} without JSON.`, true);
    }
    const error = (body as { error?: OsonError }).error;
    if (error || !res.ok) throw toProviderError(res.status, error);
    return { status: res.status, body: body as Record<string, unknown> };
  }

  return {
    name: "osonsms",
    serves: (phone) => phone.startsWith("+992"),

    async send(m) {
      const params: Record<string, string> = {
        from: settings.sender,
        phone_number: m.phone.replace(/^\+/, ""),
        msg: m.text,
        // message-api's message id: OsonSMS never sends the same txn_id twice, which makes a retry safe.
        txn_id: m.id,
      };
      if (m.confidential) params.is_confidential = "true";
      try {
        const { body } = await call("sendsms_v1.php", params);
        const parts = Number(body.smsc_msg_parts);
        return {
          providerMessageId: body.msg_id === undefined || body.msg_id === null ? null : String(body.msg_id),
          parts: Number.isInteger(parts) && parts > 0 ? parts : 1,
        };
      } catch (error) {
        // An earlier attempt with this txn_id got through (its answer was lost): the message is already sent.
        if (error instanceof ProviderError && error.code === String(DUPLICATE_TXN_ID)) return { providerMessageId: null, parts: 1 };
        throw error;
      }
    },

    async status(providerMessageId) {
      const { body } = await call("query_sms.php", { msg_id: providerMessageId, txn_id: randomUUID() });
      const state = String(body.status ?? body.message_state ?? "UNKNOWN").toUpperCase();
      return DELIVERY_STATES[state] ?? "sent";
    },

    async balance() {
      const { body } = await call("check_balance.php", { txn_id: randomUUID() });
      const balance = Number(body.balance);
      if (!Number.isFinite(balance)) throw new ProviderError("BAD_RESPONSE", "OsonSMS gave no balance.", true);
      return { amount: balance, currency: "TJS" };
    },
  };
}

/** What an OsonSMS error answer means: its own error_type when it gives one, else by code and HTTP status. */
function toProviderError(httpStatus: number, error: OsonError | undefined): ProviderError {
  const code = error?.code === undefined ? `HTTP_${httpStatus}` : String(error.code);
  const message = error?.msg?.trim() || `OsonSMS answered HTTP ${httpStatus}.`;
  const retriable =
    error?.error_type === "retriable"
      ? true
      : error?.error_type === "fatal"
        ? false
        : RETRIABLE_CODES.has(Number(error?.code)) || httpStatus >= 500;
  return new ProviderError(code, message, retriable);
}

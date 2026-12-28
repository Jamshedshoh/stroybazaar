// Codes go out by SMS through apps/message-api, which picks the provider (OsonSMS, or a backup: Twilio or
// Telnyx) and logs every message; to a connected Telegram chat through its telegram channel.
import type { SmsSender } from "./sms";
import type { TelegramSender } from "./telegram";

/**
 * message-api refused the message or couldn't be reached. `code` is message-api's error code, or UNREACHABLE /
 * TIMEOUT / NOT_CONFIGURED. `maybeSent`: the message may still arrive (a send timed out), so its code is kept.
 */
export class MessageNotSent extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly maybeSent = false,
  ) {
    super(message);
    this.name = "MessageNotSent";
  }
}

/** message-api couldn't say whether a code the provider holds is right: `code` is its error code, or UNREACHABLE / TIMEOUT. */
export class CodeNotChecked extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "CodeNotChecked";
  }
}

export type MessageApiSettings = {
  /** message-api's base URL, with /v1. */
  url: string;
  /** auth-api's own service key, one of message-api's MESSAGE_API_KEYS. */
  key: string;
  /** message-api tries a provider twice, 12 s each, before answering. */
  timeoutMs?: number;
};

export type Senders = { sms: SmsSender; telegram: TelegramSender };

export function createMessageApiSenders(settings: MessageApiSettings, fetchImpl: typeof fetch = fetch): Senders {
  const url = `${settings.url.replace(/\/+$/, "")}/messages`;
  const timeoutMs = settings.timeoutMs ?? 30_000;

  const request = (to: string, body: Record<string, unknown>) =>
    fetchImpl(to, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": settings.key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

  /** Sends one message; message-api's answer, whose entries say whether the provider sent its own code. */
  async function post(body: Record<string, unknown>): Promise<{ messages?: { id: string; providerCode?: boolean }[] }> {
    let res: Response;
    try {
      res = await request(url, body);
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      // A timeout may come after message-api handed the message to the provider.
      if (timedOut) throw new MessageNotSent("TIMEOUT", "message-api didn't answer in time.", true);
      throw new MessageNotSent("UNREACHABLE", "message-api can't be reached.");
    }
    if (res.ok) return ((await res.json().catch(() => undefined)) ?? {}) as { messages?: { id: string; providerCode?: boolean }[] };
    const answer = (await res.json().catch(() => undefined)) as { code?: string; message?: string; details?: { maybeSent?: unknown } } | undefined;
    throw new MessageNotSent(
      answer?.code ?? `HTTP_${res.status}`,
      answer?.message ?? `message-api answered HTTP ${res.status}.`,
      answer?.details?.maybeSent === true,
    );
  }

  // Every SMS auth-api sends carries a code, so message-api logs it with the digits hidden. Telegram also carries
  // notices, which say whether they do.
  return {
    sms: {
      // oneTimeCode: a provider with its own codes (Twilio Verify) sends its code instead, and the entry says so.
      async send(phone, text, meta) {
        const answer = await post({
          channel: "sms",
          to: { phone },
          purpose: meta.purpose,
          text,
          confidential: true,
          oneTimeCode: true,
          ...(meta.userId && { userId: meta.userId }),
        });
        const entry = answer.messages?.[0];
        return entry?.providerCode === true ? { providerCodeId: entry.id } : undefined;
      },
      async check(providerCodeId, code) {
        let res: Response;
        try {
          res = await request(`${url}/${encodeURIComponent(providerCodeId)}/code-check`, { code });
        } catch (error) {
          const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
          throw new CodeNotChecked(timedOut ? "TIMEOUT" : "UNREACHABLE", timedOut ? "message-api didn't answer in time." : "message-api can't be reached.");
        }
        const answer = (await res.json().catch(() => undefined)) as { approved?: unknown; code?: string; message?: string } | undefined;
        if (res.ok) return answer?.approved === true;
        throw new CodeNotChecked(answer?.code ?? `HTTP_${res.status}`, answer?.message ?? `message-api answered HTTP ${res.status}.`);
      },
    },
    telegram: {
      send: async (chatId, text, meta) => {
        await post({
          channel: "telegram",
          to: { chatId },
          purpose: meta.purpose,
          text,
          confidential: meta.confidential,
          ...(meta.userId && { userId: meta.userId }),
        });
      },
    },
  };
}

/** Senders for an auth-api given MESSAGE_API_URL but no MESSAGE_API_KEY: every code fails honestly instead of only being logged. */
export function notConfiguredSenders(): Senders {
  const fail = async () => {
    throw new MessageNotSent("NOT_CONFIGURED", "MESSAGE_API_KEY is not set.");
  };
  return { sms: { send: fail }, telegram: { send: fail } };
}

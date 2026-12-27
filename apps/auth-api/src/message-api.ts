// Codes go out through apps/message-api, which picks the provider (OsonSMS, SMTP) and logs every message.
import type { EmailSender } from "./email";
import type { SmsSender } from "./sms";

/** message-api refused the message or couldn't be reached. `code` is message-api's error code, or UNREACHABLE / TIMEOUT. */
export class MessageNotSent extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "MessageNotSent";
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

export function createMessageApiSenders(settings: MessageApiSettings, fetchImpl: typeof fetch = fetch): { sms: SmsSender; email: EmailSender } {
  const url = `${settings.url.replace(/\/+$/, "")}/messages`;
  const timeoutMs = settings.timeoutMs ?? 30_000;

  async function post(body: Record<string, unknown>): Promise<void> {
    let res: Response;
    try {
      res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": settings.key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      throw new MessageNotSent(timedOut ? "TIMEOUT" : "UNREACHABLE", timedOut ? "message-api didn't answer in time." : "message-api can't be reached.");
    }
    if (res.ok) return;
    const answer = (await res.json().catch(() => undefined)) as { code?: string; message?: string } | undefined;
    throw new MessageNotSent(answer?.code ?? `HTTP_${res.status}`, answer?.message ?? `message-api answered HTTP ${res.status}.`);
  }

  // Every message auth-api sends carries a code, so message-api logs it with the digits hidden.
  return {
    sms: {
      send: (phone, text, meta) =>
        post({ channel: "sms", to: { phone }, purpose: meta.purpose, text, confidential: true, ...(meta.userId && { userId: meta.userId }) }),
    },
    email: {
      send: (to, subject, text, meta) =>
        post({ channel: "email", to: { email: to }, purpose: meta.purpose, subject, text, confidential: true, ...(meta.userId && { userId: meta.userId }) }),
    },
  };
}

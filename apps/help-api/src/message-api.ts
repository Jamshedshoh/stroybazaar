// Pushes to the buyer and supplier apps go out through apps/message-api, with help-api's own service key.
import type { PushSender } from "./delivery";

export type MessageApiSettings = {
  /** message-api's base URL, with /v1. */
  url: string;
  /** help-api's own key, one of message-api's MESSAGE_API_KEYS. */
  key: string;
  timeoutMs?: number;
};

export function createPushSender(settings: MessageApiSettings, fetchImpl: typeof fetch = fetch): PushSender {
  const url = `${settings.url.replace(/\/+$/, "")}/messages`;
  return {
    async send({ userId, app, title, text, data }) {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-Service-Key": settings.key },
        body: JSON.stringify({ channel: "push", to: { userId, app }, purpose: "help_reply", title, text, data }),
        signal: AbortSignal.timeout(settings.timeoutMs ?? 30_000),
      });
      if (res.ok) return;
      const answer = (await res.json().catch(() => undefined)) as { code?: string } | undefined;
      // The code only (e.g. NO_DEVICES, NOT_SENT): never the key or the text.
      throw new Error(answer?.code ?? `HTTP_${res.status}`);
    },
  };
}

/** The push sender from MESSAGE_API_URL and MESSAGE_API_KEY, or null when either is missing. */
export function readPushSender(env: Record<string, string | undefined> = process.env): PushSender | null {
  const url = env.MESSAGE_API_URL?.trim();
  const key = env.MESSAGE_API_KEY?.trim();
  return url && key ? createPushSender({ url, key }) : null;
}

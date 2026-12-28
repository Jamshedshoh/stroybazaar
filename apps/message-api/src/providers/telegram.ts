// Telegram, through the StroyBazaar bot: sign-in codes and notices to a chat that connected itself to an account
// (apps/help-api's bot does the connecting). Bot API sendMessage: https://core.telegram.org/bots/api#sendmessage.
//
// Send-only: help-api keeps receiving the bot's updates. The token is part of the URL, so it never goes into an
// error: errors carry Telegram's description, which doesn't include it. Telegram has no idempotency key, so a retry
// after a timeout may deliver twice; for a code that is the same code again.
import { ProviderError, type SendResult, type TelegramProvider } from "./types";

const TIMEOUT_MS = 10_000;

type Answer = { ok?: boolean; description?: string; result?: { message_id?: number } };

/** `apiUrl`: Telegram's Bot API, or a stand-in for local checks (TELEGRAM_API_URL). */
export function telegramProvider(token: string, fetchImpl: typeof fetch = fetch, apiUrl = "https://api.telegram.org"): TelegramProvider {
  const endpoint = `${apiUrl.replace(/\/+$/, "")}/bot${token}/sendMessage`;
  return {
    name: "telegram",
    async send(m): Promise<SendResult> {
      const res = await fetchImpl(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ chat_id: m.chatId, text: m.text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      let body: Answer | undefined;
      try {
        body = (await res.json()) as Answer;
      } catch {
        body = undefined;
      }
      if (res.ok && body?.ok) return { providerMessageId: body.result?.message_id != null ? String(body.result.message_id) : null, parts: 1 };
      const description = body?.description ?? `Telegram answered HTTP ${res.status}.`;
      // 403: the person blocked the bot or deleted the chat. Other 4xx: the chat or the text is wrong. Neither passes on a retry.
      if (res.status === 403) throw new ProviderError("TELEGRAM_BLOCKED", description, false);
      if (res.status === 429 || res.status >= 500 || !body) throw new ProviderError("TELEGRAM_UNAVAILABLE", description, true);
      throw new ProviderError("TELEGRAM_REFUSED", description, false);
    },
  };
}

/** Without TELEGRAM_BOT_TOKEN: every send fails at once, so auth-api sends the code by SMS instead. */
export const notConfiguredTelegram: TelegramProvider = {
  name: "none",
  async send() {
    throw new ProviderError("NOT_CONFIGURED", "TELEGRAM_BOT_TOKEN is not set.", false);
  },
};

import { describe, expect, it } from "vitest";
import { readProviders } from "../src/config";
import { notConfiguredTelegram, telegramProvider } from "../src/providers/telegram";
import { ProviderError } from "../src/providers/types";

const TOKEN = "123:SECRET-token";
const msg = { id: "m1", chatId: "987654321", text: "StroyBazaar code: 123456" };

type Call = { url: string; method: string; headers: Headers; body: string };

/** A fetch that records each request and answers it with `status` and the JSON `body`. */
function reply(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET", headers: new Headers(init?.headers), body: String(init?.body ?? "") });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

async function failure(promise: Promise<unknown>): Promise<ProviderError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(ProviderError);
  return error as ProviderError;
}

describe("Telegram provider", () => {
  it("sends to the chat with the bot token", async () => {
    const { fetch, calls } = reply(200, { ok: true, result: { message_id: 77, chat: { id: 987654321 } } });
    const result = await telegramProvider(TOKEN, fetch).send(msg);
    expect(result).toEqual({ providerMessageId: "77", parts: 1 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(calls[0]!.method).toBe("POST");
    expect(calls[0]!.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(calls[0]!.body)).toEqual({ chat_id: "987654321", text: "StroyBazaar code: 123456" });
  });

  it("sends through another address when given one", async () => {
    const { fetch, calls } = reply(200, { ok: true, result: { message_id: 1 } });
    await telegramProvider(TOKEN, fetch, "http://localhost:4999/").send(msg);
    expect(calls[0]!.url).toBe(`http://localhost:4999/bot${TOKEN}/sendMessage`);
  });

  it("a blocked bot is not retried", async () => {
    const { fetch } = reply(403, { ok: false, error_code: 403, description: "Forbidden: bot was blocked by the user" });
    const error = await failure(telegramProvider(TOKEN, fetch).send(msg));
    expect(error).toMatchObject({ code: "TELEGRAM_BLOCKED", retriable: false, message: "Forbidden: bot was blocked by the user" });
    expect(error.message).not.toContain(TOKEN);
  });

  it("an unknown chat is refused, not retried", async () => {
    const { fetch } = reply(400, { ok: false, error_code: 400, description: "Bad Request: chat not found" });
    expect(await failure(telegramProvider(TOKEN, fetch).send(msg))).toMatchObject({ code: "TELEGRAM_REFUSED", retriable: false });
  });

  it("a busy Telegram may be retried", async () => {
    const { fetch } = reply(429, { ok: false, error_code: 429, description: "Too Many Requests: retry after 5", parameters: { retry_after: 5 } });
    expect(await failure(telegramProvider(TOKEN, fetch).send(msg))).toMatchObject({ code: "TELEGRAM_UNAVAILABLE", retriable: true });
  });

  it("a Telegram error may be retried", async () => {
    const { fetch } = reply(502, { ok: false, error_code: 502, description: "Bad Gateway" });
    expect(await failure(telegramProvider(TOKEN, fetch).send(msg))).toMatchObject({ code: "TELEGRAM_UNAVAILABLE", retriable: true });
  });

  it("without a bot token every send is refused, naming the setting", async () => {
    expect(await failure(notConfiguredTelegram.send(msg))).toMatchObject({
      code: "NOT_CONFIGURED",
      retriable: false,
      message: "TELEGRAM_BOT_TOKEN is not set.",
    });
  });

  it("is built from TELEGRAM_BOT_TOKEN, else not configured", async () => {
    expect(readProviders({ TELEGRAM_BOT_TOKEN: TOKEN }).telegram.name).toBe("telegram");
    expect(readProviders({}).telegram).toBe(notConfiguredTelegram);
    expect(readProviders({ TELEGRAM_BOT_TOKEN: "  " }).telegram).toBe(notConfiguredTelegram);
  });
});

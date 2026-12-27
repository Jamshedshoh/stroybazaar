import { describe, expect, it } from "vitest";
import { readProviders } from "../src/config";
import { createOsonSms } from "../src/providers/osonsms";

const S = { login: "acme", token: "tok-123", sender: "StroyBazaar" };
const msg = { id: "m1", phone: "+992925550101", text: "Your order is ready", confidential: false };

type Call = { url: string; headers: Headers; signal: AbortSignal | null | undefined };

/** A fetch that records each request and answers each with the next of `answers` (status and body). */
function replies(...answers: [status: number, body: unknown, text?: boolean][]) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), signal: init?.signal });
    const [status, body, text] = answers.shift()!;
    return text
      ? new Response(String(body), { status, headers: { "content-type": "text/html" } })
      : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
const reply = (status: number, body: unknown) => replies([status, body]);
const replyText = (status: number, body: string) => replies([status, body, true]);

describe("OsonSMS", () => {
  it("serves only Tajik numbers", () => {
    const sms = createOsonSms(S, reply(201, {}).fetch);
    expect(sms.name).toBe("osonsms");
    expect(sms.serves("+992925550101")).toBe(true);
    expect(sms.serves("+79161234567")).toBe(false);
  });

  it("sends with the token header, the number without +, and confidential text", async () => {
    const { fetch, calls } = reply(201, { status: "ok", txn_id: "m1", msg_id: 9001, smsc_msg_parts: 2, timestamp: "2026-12-27 10:00:00" });
    const result = await createOsonSms(S, fetch).send({ id: "m1", phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true });
    expect(result).toEqual({ providerMessageId: "9001", parts: 2 });
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://api.osonsms.com/sendsms_v1.php");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      login: "acme",
      from: "StroyBazaar",
      phone_number: "992925550101",
      msg: "StroyBazaar code: 123456",
      txn_id: "m1",
      is_confidential: "true",
    });
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer tok-123");
    // Each request has its own time limit.
    expect(calls[0]!.signal).toBeInstanceOf(AbortSignal);
  });

  it("leaves is_confidential out for ordinary texts", async () => {
    const { fetch, calls } = reply(201, { status: "ok", txn_id: "m1", msg_id: 9002, smsc_msg_parts: 1 });
    await createOsonSms(S, fetch).send(msg);
    expect(new URL(calls[0]!.url).searchParams.has("is_confidential")).toBe(false);
  });

  it("treats a duplicate txn_id (108) as already sent", async () => {
    const { fetch } = reply(409, { error: { code: 108, msg: "Duplicate txn_id. It should be unique.", timestamp: "2026-12-27 10:00:00" } });
    expect(await createOsonSms(S, fetch).send(msg)).toEqual({ providerMessageId: null, parts: 1 });
  });

  it.each([
    [402, 119, false],
    [422, 107, false],
    [401, 114, false],
    [401, 105, false],
    [422, 106, false],
    [500, 109, true],
    [501, 112, true],
    [599, 113, true],
  ])("HTTP %i with error %i is retriable: %s", async (status, code, retriable) => {
    const { fetch } = reply(status, { error: { code, msg: "x", timestamp: "2026-12-27 10:00:00" } });
    await expect(createOsonSms(S, fetch).send(msg)).rejects.toMatchObject({ code: String(code), retriable });
  });

  it("follows error_type when OsonSMS gives one", async () => {
    const { fetch } = reply(422, { error: { code: 107, error_type: "retriable", msg: "Sender is not registered", timestamp: "2026-12-27 10:00:00" } });
    await expect(createOsonSms(S, fetch).send(msg)).rejects.toMatchObject({ code: "107", retriable: true, message: "Sender is not registered" });
  });

  it("counts an answer that isn't OsonSMS JSON as retriable, and never puts the token in the error", async () => {
    const { fetch } = replyText(502, "<html>Bad Gateway</html>");
    const error = await createOsonSms(S, fetch).send(msg).catch((e: Error) => e);
    expect(error).toMatchObject({ code: "BAD_RESPONSE", retriable: true });
    expect(String((error as Error).message)).not.toContain("tok-123");
  });

  it("reads the balance and the delivery state, each with a fresh txn_id", async () => {
    const { fetch, calls } = replies(
      [200, { balance: 125.5 }],
      [200, { status: "DELIVERED" }],
      [200, { message_state: "UNDELIVERABLE" }],
      [200, { status: "ACCEPTED" }],
    );
    const sms = createOsonSms(S, fetch);
    expect(await sms.balance!()).toEqual({ amount: 125.5, currency: "TJS" });
    expect(await sms.status!("9001")).toBe("delivered");
    expect(await sms.status!("9001")).toBe("undelivered");
    expect(await sms.status!("9001")).toBe("sent");

    const urls = calls.map((c) => new URL(c.url));
    expect(urls.map((u) => u.pathname)).toEqual(["/check_balance.php", "/query_sms.php", "/query_sms.php", "/query_sms.php"]);
    expect(urls[1]!.searchParams.get("msg_id")).toBe("9001");
    for (const u of urls) expect(u.searchParams.get("login")).toBe("acme");
    const txnIds = urls.map((u) => u.searchParams.get("txn_id"));
    expect(txnIds.every(Boolean)).toBe(true);
    expect(new Set(txnIds).size).toBe(4);
    for (const c of calls) expect(c.headers.get("authorization")).toBe("Bearer tok-123");
  });

  it("refuses to start with a missing setting, without printing any value", () => {
    expect(() => readProviders({ SMS_PROVIDER: "osonsms", OSONSMS_LOGIN: "acme", OSONSMS_TOKEN: "secret-tok" })).toThrow(
      "SMS_PROVIDER=osonsms needs OSONSMS_LOGIN, OSONSMS_TOKEN, OSONSMS_SENDER",
    );
    expect.assertions(2);
    try {
      readProviders({ SMS_PROVIDER: "osonsms", OSONSMS_TOKEN: "secret-tok" });
    } catch (e) {
      expect(String(e)).not.toContain("secret-tok");
    }
  });

  it("is chosen by SMS_PROVIDER=osonsms with every setting", () => {
    const providers = readProviders({ SMS_PROVIDER: "osonsms", OSONSMS_LOGIN: "acme", OSONSMS_TOKEN: "tok", OSONSMS_SENDER: "StroyBazaar" });
    expect(providers.sms.name).toBe("osonsms");
  });
});

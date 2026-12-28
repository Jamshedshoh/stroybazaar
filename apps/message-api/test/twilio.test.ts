import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { readProviders } from "../src/config";
import { createTwilioSms } from "../src/providers/twilio";
import { ProviderError } from "../src/providers/types";
import { KEY, providers, resetDatabase, sms } from "./helpers";

const S = { accountSid: "AC123", authToken: "tw-secret", from: "StroyBazaar" };
const msg = { id: "m1", phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true };
const BASE = "https://api.twilio.com/2010-04-01/Accounts/AC123";

type Call = { url: string; method: string; headers: Headers; body: string; signal: AbortSignal | null | undefined };

/** A fetch that records each request and answers each with the next of `answers`: a status and a JSON body, or a thrown error. */
function replies(...answers: ([status: number, body: unknown] | Error | Response)[]) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET", headers: new Headers(init?.headers), body: String(init?.body ?? ""), signal: init?.signal });
    const answer = answers.shift()!;
    if (answer instanceof Error) throw answer;
    if (answer instanceof Response) return answer;
    const [status, body] = answer;
    return typeof body === "string"
      ? new Response(body, { status, headers: { "content-type": "text/html" } })
      : new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}
const reply = (status: number, body: unknown) => replies([status, body]);
const timeout = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");
/** An answer whose headers came (the provider took the request) but whose body broke off with `error`. */
const brokenBody = (status: number, error: Error) =>
  new Response(new ReadableStream({ start: (controller) => controller.error(error) }), { status, headers: { "content-type": "application/json" } });

describe("Twilio", () => {
  it("serves any E.164 number", () => {
    const twilio = createTwilioSms(S, reply(201, {}).fetch);
    expect(twilio.name).toBe("twilio");
    expect(twilio.serves("+992925550101")).toBe(true);
    expect(twilio.serves("+79161234567")).toBe(true);
    expect(twilio.serves("992925550101")).toBe(false);
  });

  it("sends To, From and Body form-encoded with Basic auth", async () => {
    const { fetch, calls } = reply(201, { sid: "SM0123", status: "queued", num_segments: "2" });
    expect(await createTwilioSms(S, fetch).send(msg)).toEqual({ providerMessageId: "SM0123", parts: 2 });
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe(`${BASE}/Messages.json`);
    expect(call.headers.get("content-type")).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(call.body))).toEqual({ To: "+992925550101", From: "StroyBazaar", Body: "StroyBazaar code: 123456" });
    expect(call.headers.get("authorization")).toBe(`Basic ${Buffer.from("AC123:tw-secret").toString("base64")}`);
    expect(call.signal).toBeInstanceOf(AbortSignal);
  });

  it("counts 1 part when num_segments is missing or 0", async () => {
    const { fetch } = replies([201, { sid: "SM1", num_segments: "0" }], [201, { sid: "SM2" }]);
    const twilio = createTwilioSms(S, fetch);
    expect(await twilio.send(msg)).toEqual({ providerMessageId: "SM1", parts: 1 });
    expect(await twilio.send(msg)).toEqual({ providerMessageId: "SM2", parts: 1 });
  });

  it.each([
    [429, 20429, true],
    [400, 21211, false],
    [400, 21408, false],
    [401, 20003, false],
    [500, 20500, false],
  ])("HTTP %i with code %s is retriable: %s", async (status, code, retriable) => {
    const { fetch } = reply(status, { code, message: "x", more_info: `https://www.twilio.com/docs/errors/${code}`, status });
    await expect(createTwilioSms(S, fetch).send(msg)).rejects.toMatchObject({ code: String(code), retriable, message: "x" });
  });

  it("never retries a timeout or a lost connection, and calls them TIMEOUT and NETWORK_ERROR", async () => {
    const timedOut = await createTwilioSms(S, replies(timeout()).fetch).send(msg).catch((e: unknown) => e);
    expect(timedOut).toBeInstanceOf(ProviderError);
    expect(timedOut).toMatchObject({ code: "TIMEOUT", retriable: false });
    const lost = await createTwilioSms(S, replies(new TypeError("fetch failed")).fetch).send(msg).catch((e: unknown) => e);
    expect(lost).toBeInstanceOf(ProviderError);
    expect(lost).toMatchObject({ code: "NETWORK_ERROR", retriable: false });
  });

  it("counts a 201 whose body broke off as a timeout or a lost connection, never retried", async () => {
    const timedOut = await createTwilioSms(S, replies(brokenBody(201, timeout())).fetch).send(msg).catch((e: unknown) => e);
    expect(timedOut).toBeInstanceOf(ProviderError);
    expect(timedOut).toMatchObject({ code: "TIMEOUT", retriable: false });
    const lost = await createTwilioSms(S, replies(brokenBody(201, new TypeError("terminated"))).fetch).send(msg).catch((e: unknown) => e);
    expect(lost).toMatchObject({ code: "NETWORK_ERROR", retriable: false });
  });

  it("calls an answer that isn't JSON BAD_RESPONSE, not retriable, without the token", async () => {
    const error = await createTwilioSms(S, reply(502, "<html>Bad Gateway</html>").fetch).send(msg).catch((e: Error) => e);
    expect(error).toMatchObject({ code: "BAD_RESPONSE", retriable: false });
    expect(String((error as Error).message)).not.toContain("tw-secret");
  });

  it("maps delivery states", async () => {
    const states = ["delivered", "undelivered", "failed", "canceled", "queued", "accepted", "sending", "sent"];
    const { fetch, calls } = replies(...states.map((status): [number, unknown] => [200, { sid: "SM0123", status }]));
    const twilio = createTwilioSms(S, fetch);
    const seen = [];
    for (const _ of states) seen.push(await twilio.status!("SM0123"));
    expect(seen).toEqual(["delivered", "undelivered", "undelivered", "undelivered", "sent", "sent", "sent", "sent"]);
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe(`${BASE}/Messages/SM0123.json`);
    expect(calls[0]!.headers.get("authorization")).toMatch(/^Basic /);
  });

  it("signs in with an API key and its secret when given one, still under the account", async () => {
    const { fetch, calls } = replies([201, { sid: "SM1", num_segments: "1" }], [200, { balance: "1.5", currency: "USD" }]);
    const twilio = createTwilioSms({ accountSid: "AC123", apiKey: "SK456", apiSecret: "key-secret", from: "StroyBazaar" }, fetch);
    await twilio.send(msg);
    await twilio.balance!();
    for (const call of calls) {
      expect(call.url.startsWith(`${BASE}/`)).toBe(true);
      expect(call.headers.get("authorization")).toBe(`Basic ${Buffer.from("SK456:key-secret").toString("base64")}`);
    }
  });

  it("reads the balance in the account's currency", async () => {
    const { fetch, calls } = replies([200, { account_sid: "AC123", balance: "12.345", currency: "USD" }], [200, { balance: "n/a", currency: "USD" }]);
    const twilio = createTwilioSms(S, fetch);
    expect(await twilio.balance!()).toEqual({ amount: 12.345, currency: "USD" });
    expect(calls[0]!.url).toBe(`${BASE}/Balance.json`);
    await expect(twilio.balance!()).rejects.toMatchObject({ code: "BAD_RESPONSE" });
  });

  it("is chosen by SMS_PROVIDER=twilio, and refuses to start without its settings", () => {
    const env = { SMS_PROVIDER: "twilio", TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM: "+15550001111" };
    expect(readProviders(env).sms.name).toBe("twilio");
    const missing = () => readProviders({ SMS_PROVIDER: "twilio", TWILIO_AUTH_TOKEN: "secret-tw" });
    expect(missing).toThrow("SMS_PROVIDER=twilio needs TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM");
    expect(() => {
      try {
        missing();
      } catch (e) {
        if (String(e).includes("secret-tw")) throw new Error("the error printed the token");
      }
    }).not.toThrow();
  });

  describe("through POST /messages", () => {
    beforeEach(resetDatabase);

    it("a timed-out Twilio send is tried once and may have gone out", async () => {
      const { fetch, calls } = replies(timeout(), [201, { sid: "SM-late" }]);
      const app = createApp({ providers: { ...providers, sms: createTwilioSms(S, fetch) }, serviceKeys: new Map([["k-auth", "auth-api"]]) });
      const res = await request(app).post("/v1/messages").set(KEY).send(sms()).expect(502);
      expect(res.body).toMatchObject({ code: "NOT_SENT", details: { maybeSent: true } });
      expect(calls).toHaveLength(1);
    });
  });
});

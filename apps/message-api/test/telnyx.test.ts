import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { readProviders } from "../src/config";
import { createTelnyxSms } from "../src/providers/telnyx";
import { ProviderError } from "../src/providers/types";
import { KEY, providers, resetDatabase, sms } from "./helpers";

const S = { apiKey: "KEY-secret", from: "StroyBazaar", messagingProfileId: "prof-1" };
const msg = { id: "m1", phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true };

type Call = { url: string; method: string; headers: Headers; body: string };

/** A fetch that records each request and answers each with the next of `answers`: a status and a JSON body, or a thrown error. */
function replies(...answers: ([status: number, body: unknown] | Error | Response)[]) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), method: init?.method ?? "GET", headers: new Headers(init?.headers), body: String(init?.body ?? "") });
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
const appWith = (fetch: typeof globalThis.fetch) =>
  createApp({ providers: { ...providers, sms: createTelnyxSms(S, fetch) }, serviceKeys: new Map([["k-auth", "auth-api"]]) });

describe("Telnyx", () => {
  it("serves any E.164 number", () => {
    const telnyx = createTelnyxSms(S, reply(200, {}).fetch);
    expect(telnyx.name).toBe("telnyx");
    expect(telnyx.serves("+992925550101")).toBe(true);
    expect(telnyx.serves("+79161234567")).toBe(true);
    expect(telnyx.serves("992925550101")).toBe(false);
  });

  it("sends JSON with the Bearer key and the message id as Idempotency-Key", async () => {
    const { fetch, calls } = reply(200, { data: { id: "msg-uuid", parts: 2, to: [{ phone_number: "+992925550101", status: "queued" }] } });
    expect(await createTelnyxSms(S, fetch).send(msg)).toEqual({ providerMessageId: "msg-uuid", parts: 2 });
    const call = calls[0]!;
    expect(call.method).toBe("POST");
    expect(call.url).toBe("https://api.telnyx.com/v2/messages");
    expect(call.headers.get("authorization")).toBe("Bearer KEY-secret");
    expect(call.headers.get("idempotency-key")).toBe("m1");
    expect(call.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(call.body)).toEqual({ from: "StroyBazaar", to: "+992925550101", text: "StroyBazaar code: 123456", messaging_profile_id: "prof-1" });
  });

  it("leaves messaging_profile_id out when there is none", async () => {
    const { fetch, calls } = reply(200, { data: { id: "x", parts: 1 } });
    await createTelnyxSms({ apiKey: "KEY-secret", from: "+15550001111" }, fetch).send(msg);
    expect(JSON.parse(calls[0]!.body)).not.toHaveProperty("messaging_profile_id");
  });

  it("counts 1 part when parts is missing", async () => {
    expect(await createTelnyxSms(S, reply(200, { data: { id: "x" } }).fetch).send(msg)).toEqual({ providerMessageId: "x", parts: 1 });
  });

  it.each([
    [401, "10009", false],
    [402, "20100", false],
    [422, "40309", false],
    [400, "10002", false],
    [429, "10011", true],
    [500, "10000", true],
    [503, "10016", true],
  ])("HTTP %i with code %s is retriable: %s", async (status, code, retriable) => {
    const { fetch } = reply(status, { errors: [{ code, title: "t", detail: "d" }] });
    await expect(createTelnyxSms(S, fetch).send(msg)).rejects.toMatchObject({ code, retriable, message: "d" });
  });

  it("calls a 409 still-in-progress answer IN_PROGRESS, retriable", async () => {
    const { fetch } = reply(409, { errors: [{ code: "10036", title: "Resource is being processed" }] });
    await expect(createTelnyxSms(S, fetch).send(msg)).rejects.toMatchObject({
      code: "IN_PROGRESS",
      retriable: true,
      message: "Resource is being processed",
    });
  });

  it("lets a timeout through for a retry, and calls an answer that isn't JSON BAD_RESPONSE, retriable, without the key", async () => {
    const thrown = timeout();
    const timedOut = await createTelnyxSms(S, replies(thrown).fetch).send(msg).catch((e: unknown) => e);
    expect(timedOut).toBe(thrown);
    expect(timedOut).not.toBeInstanceOf(ProviderError);

    const error = await createTelnyxSms(S, reply(502, "<html>Bad Gateway</html>").fetch).send(msg).catch((e: Error) => e);
    expect(error).toMatchObject({ code: "BAD_RESPONSE", retriable: true });
    expect(String((error as Error).message)).not.toContain("KEY-secret");
  });

  it("leaves a body that broke off to the retry", async () => {
    const thrown = timeout();
    expect(await createTelnyxSms(S, replies(brokenBody(200, thrown)).fetch).send(msg).catch((e: unknown) => e)).toBe(thrown);
  });

  it("maps delivery states", async () => {
    const states = ["delivered", "read", "delivery_failed", "sending_failed", "expired", "failed", "gw_timeout", "dlr_timeout", "queued", "sending", "sent", "delivery_unconfirmed"];
    const { fetch, calls } = replies(...states.map((status): [number, unknown] => [200, { data: { id: "msg-uuid", to: [{ status }] } }]));
    const telnyx = createTelnyxSms(S, fetch);
    const seen = [];
    for (const _ of states) seen.push(await telnyx.status!("msg-uuid"));
    expect(seen).toEqual([
      "delivered",
      "delivered",
      "undelivered",
      "undelivered",
      "undelivered",
      "undelivered",
      "undelivered",
      "undelivered",
      "sent",
      "sent",
      "sent",
      "sent",
    ]);
    expect(calls[0]!.method).toBe("GET");
    expect(calls[0]!.url).toBe("https://api.telnyx.com/v2/messages/msg-uuid");
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer KEY-secret");
  });

  it("reads the balance", async () => {
    const { fetch, calls } = reply(200, { data: { record_type: "balance", balance: "300.00", currency: "USD" } });
    expect(await createTelnyxSms(S, fetch).balance!()).toEqual({ amount: 300, currency: "USD" });
    expect(calls[0]!.url).toBe("https://api.telnyx.com/v2/balance");
  });

  it("is chosen by SMS_PROVIDER=telnyx and checks its settings", () => {
    expect(readProviders({ SMS_PROVIDER: "telnyx", TELNYX_API_KEY: "k", TELNYX_FROM: "StroyBazaar", TELNYX_MESSAGING_PROFILE_ID: "p" }).sms.name).toBe("telnyx");
    expect(readProviders({ SMS_PROVIDER: "telnyx", TELNYX_API_KEY: "k", TELNYX_FROM: "+15550001111" }).sms.name).toBe("telnyx");

    let missing = "";
    try {
      readProviders({ SMS_PROVIDER: "telnyx", TELNYX_API_KEY: "secret-tx" });
    } catch (e) {
      missing = String(e);
    }
    expect(missing).toContain("SMS_PROVIDER=telnyx needs TELNYX_API_KEY, TELNYX_FROM");
    expect(missing).not.toContain("secret-tx");

    expect(() => readProviders({ SMS_PROVIDER: "telnyx", TELNYX_API_KEY: "k", TELNYX_FROM: "StroyBazaar" })).toThrow(
      "TELNYX_FROM is a sender name: it needs TELNYX_MESSAGING_PROFILE_ID",
    );
  });

  describe("through POST /messages", () => {
    beforeEach(resetDatabase);

    it("a retried send after a timeout carries the same Idempotency-Key", async () => {
      const { fetch, calls } = replies(timeout(), [200, { data: { id: "msg-1", parts: 1 } }]);
      const res = await request(appWith(fetch)).post("/v1/messages").set(KEY).send(sms()).expect(201);
      const row = await prisma.message.findFirstOrThrow();
      expect(res.body.messages[0]).toMatchObject({ id: row.id, provider: "telnyx", status: "sent" });
      expect(calls.map((c) => c.headers.get("idempotency-key"))).toEqual([row.id, row.id]);
      expect(row.providerMessageId).toBe("msg-1");
    });

    it("a timeout followed by another failure on the retry may still have gone out", async () => {
      const { fetch } = replies(timeout(), [503, { errors: [{ code: "10016", title: "Idempotency unavailable" }] }]);
      const res = await request(appWith(fetch)).post("/v1/messages").set(KEY).send(sms()).expect(502);
      expect(res.body).toMatchObject({ code: "NOT_SENT", details: { maybeSent: true } });
    });

    it("a retry Telnyx still works on may have gone out", async () => {
      const { fetch } = replies(timeout(), [409, { errors: [{ code: "10036", title: "Resource is being processed" }] }]);
      const res = await request(appWith(fetch)).post("/v1/messages").set(KEY).send(sms()).expect(502);
      expect(res.body).toMatchObject({ code: "NOT_SENT", details: { maybeSent: true } });
    });
  });
});

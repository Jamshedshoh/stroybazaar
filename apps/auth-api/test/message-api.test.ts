import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, defaultOptions } from "../src/app";
import { createMessageApiSenders, MessageNotSent } from "../src/message-api";
import type { SmsSender } from "../src/sms";
import {
  bearer,
  captureEmail,
  captureSms,
  emailed,
  http,
  lastEmailCodeFor,
  login,
  resetDatabase,
  seedAccounts,
  sent,
  setPassword,
  setSwitches,
  TEST_PASSWORD,
} from "./helpers";

type Call = { url: string; headers: Headers; body: string };

/** A fetch that records each request and answers with `status` and `body`. */
function reply(status: number, body: unknown) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), headers: new Headers(init?.headers), body: String(init?.body) });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const NEW = "+992935550303";
const BUYER = "+992925550101";

beforeEach(resetDatabase);

describe("message-api client", () => {
  it("posts a confidential SMS with the service key", async () => {
    const { fetch, calls } = reply(201, { messages: [] });
    await createMessageApiSenders({ url: "http://m/v1", key: "k-auth" }, fetch).sms.send("+992925550101", "StroyBazaar code: 123456", {
      purpose: "signup_code",
    });
    expect(calls[0]!.url).toBe("http://m/v1/messages");
    expect(calls[0]!.headers.get("x-service-key")).toBe("k-auth");
    expect(calls[0]!.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(calls[0]!.body)).toEqual({
      channel: "sms",
      to: { phone: "+992925550101" },
      purpose: "signup_code",
      text: "StroyBazaar code: 123456",
      confidential: true,
    });
  });

  it("posts a confidential email with whose it is", async () => {
    const { fetch, calls } = reply(201, { messages: [] });
    await createMessageApiSenders({ url: "http://m/v1/", key: "k-auth" }, fetch).email.send(
      "a@example.com",
      "StroyBazaar code: 123456",
      "Your StroyBazaar code is 123456.",
      { purpose: "email_login_code", userId: "u1" },
    );
    expect(calls[0]!.url).toBe("http://m/v1/messages");
    expect(JSON.parse(calls[0]!.body)).toEqual({
      channel: "email",
      to: { email: "a@example.com" },
      purpose: "email_login_code",
      subject: "StroyBazaar code: 123456",
      text: "Your StroyBazaar code is 123456.",
      confidential: true,
      userId: "u1",
    });
  });

  it("throws when message-api refuses or can't be reached", async () => {
    const refused = reply(502, { code: "NOT_SENT", message: "The message could not be sent.", details: { retriable: true } });
    await expect(
      createMessageApiSenders({ url: "http://m/v1", key: "k" }, refused.fetch).sms.send(BUYER, "x", { purpose: "signup_code" }),
    ).rejects.toMatchObject({ code: "NOT_SENT", maybeSent: false });

    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof globalThis.fetch;
    await expect(createMessageApiSenders({ url: "http://m/v1", key: "k" }, down).sms.send(BUYER, "x", { purpose: "signup_code" })).rejects.toMatchObject({
      code: "UNREACHABLE",
      maybeSent: false,
    });
  });

  it("says a code may have gone out when message-api doesn't answer in time, or says so itself", async () => {
    const silent = ((_url: string | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal!.reason)))) as typeof globalThis.fetch;
    await expect(
      createMessageApiSenders({ url: "http://m/v1", key: "k", timeoutMs: 50 }, silent).sms.send(BUYER, "x", { purpose: "signup_code" }),
    ).rejects.toMatchObject({ code: "TIMEOUT", maybeSent: true });

    const timedOut = reply(502, { code: "NOT_SENT", message: "The message could not be sent.", details: { retriable: true, maybeSent: true } });
    await expect(
      createMessageApiSenders({ url: "http://m/v1", key: "k" }, timedOut.fetch).sms.send(BUYER, "x", { purpose: "signup_code" }),
    ).rejects.toMatchObject({ code: "NOT_SENT", maybeSent: true });
  });
});

describe("codes that can't be sent", () => {
  it("answers CODE_NOT_SENT and withdraws the code when sending fails, so trying again works", async () => {
    let failures = 1;
    const flaky: SmsSender = {
      async send(phone, message, meta) {
        if (failures-- > 0) throw new Error("message-api is down");
        await captureSms.send(phone, message, meta);
      },
    };
    const failingApp = createApp({ sms: flaky, email: captureEmail, otpRateLimit: 1000, loginRateLimit: 1000 });

    const res = await request(failingApp).post("/v1/auth/signup/request").send({ phone: NEW }).expect(503);
    expect(res.body).toEqual({ code: "CODE_NOT_SENT", message: "We couldn't send the code. Try again in a minute." });
    expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(0);

    await request(failingApp).post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    expect(sent).toHaveLength(1);
    expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(1);
  });

  it("keeps a code that may have gone out, so it works if it arrives and still counts", async () => {
    const slow: SmsSender = {
      async send() {
        throw new MessageNotSent("TIMEOUT", "message-api didn't answer in time.", true);
      },
    };
    const slowApp = createApp({ sms: slow, email: captureEmail, otpRateLimit: 1000, loginRateLimit: 1000 });
    const res = await request(slowApp).post("/v1/auth/signup/request").send({ phone: NEW }).expect(503);
    expect(res.body.code).toBe("CODE_NOT_SENT");
    expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(1);
  });

  it("refuses to send codes when MESSAGE_API_URL is set without MESSAGE_API_KEY", async () => {
    const saved = { url: process.env.MESSAGE_API_URL, key: process.env.MESSAGE_API_KEY };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      process.env.MESSAGE_API_URL = "http://m/v1";
      delete process.env.MESSAGE_API_KEY;
      const { sms, email } = defaultOptions();
      await expect(sms.send(NEW, "x", { purpose: "signup_code" })).rejects.toMatchObject({ code: "NOT_CONFIGURED", maybeSent: false });
      await expect(email.send("a@example.com", "s", "t", { purpose: "email_link_code" })).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("MESSAGE_API_KEY is not set"));
    } finally {
      for (const [name, value] of [["MESSAGE_API_URL", saved.url], ["MESSAGE_API_KEY", saved.key]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      warn.mockRestore();
    }
  });

  it("answers CODE_NOT_SENT when message-api isn't running", async () => {
    const senders = createMessageApiSenders({ url: "http://127.0.0.1:9/v1", key: "k", timeoutMs: 2000 });
    const unreachable = createApp({ ...senders, otpRateLimit: 1000, loginRateLimit: 1000 });
    const res = await request(unreachable).post("/v1/auth/signup/request").send({ phone: NEW }).expect(503);
    expect(res.body.code).toBe("CODE_NOT_SENT");
    expect(await prisma.otpCode.count()).toBe(0);
  });
});

describe("what each code is for", () => {
  it("tells message-api what each code is for", async () => {
    await seedAccounts();
    const buyer = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });

    // Sign-up, then the first password of an account that has none.
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    await http().post("/v1/auth/otp/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    // A code at every sign-in, then a password reset by SMS (the account has no email).
    await setPassword(BUYER, TEST_PASSWORD);
    await setSwitches({ signInCode: true });
    await http().post("/v1/auth/password/login").send({ phone: BUYER, password: TEST_PASSWORD, app: "buyer" }).expect(200);
    await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    expect(sent.map((m) => m.meta)).toEqual([
      { purpose: "signup_code" },
      { purpose: "password_setup_code", userId: buyer.id },
      { purpose: "login_code", userId: buyer.id },
      { purpose: "password_reset_code", userId: buyer.id },
    ]);

    // Adding an email, then signing in with it.
    await setSwitches({ signInCode: false });
    const { token } = await login(BUYER);
    await http().post("/v1/auth/email/link/request").set(bearer(token)).send({ email: "ali@example.com" }).expect(200);
    await http()
      .post("/v1/auth/email/link/confirm")
      .set(bearer(token))
      .send({ email: "ali@example.com", code: lastEmailCodeFor("ali@example.com") })
      .expect(200);
    await http().post("/v1/auth/email/request").send({ email: "ali@example.com", password: TEST_PASSWORD }).expect(200);
    expect(emailed.map((m) => m.meta)).toEqual([
      { purpose: "email_link_code", userId: buyer.id },
      { purpose: "email_login_code", userId: buyer.id },
    ]);
  });
});

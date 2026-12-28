import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { notConfiguredTelegram } from "../src/providers/telegram";
import { ProviderError } from "../src/providers/types";
import {
  emailSent,
  fakeSms,
  fakeTelegram,
  fakeVerify,
  http,
  KEY,
  providers,
  resetDatabase,
  sms,
  smsSent,
  telegram,
  telegramSent,
  verifyHttp,
  verifyStarted,
} from "./helpers";

beforeEach(resetDatabase);

describe("POST /v1/messages", () => {
  it("refuses a request without a valid service key", async () => {
    await http().post("/v1/messages").send(sms()).expect(401);
    await http().post("/v1/messages").set({ "X-Service-Key": "wrong" }).send(sms()).expect(401);
    expect(smsSent).toEqual([]);
    expect(await prisma.message.count()).toBe(0);
  });

  it("sends an SMS, logs it with the code hidden, and prices it per part", async () => {
    const res = await http()
      .post("/v1/messages")
      .set(KEY)
      .send({ channel: "sms", to: { phone: "+992925550101" }, purpose: "signup_code", text: "StroyBazaar code: 123456", confidential: true })
      .expect(201);
    expect(res.body.messages).toEqual([
      expect.objectContaining({ channel: "sms", status: "sent", provider: "fake", parts: 1, recipient: "+992925550101" }),
    ]);
    expect(smsSent[0]).toMatchObject({ id: res.body.messages[0].id, phone: "+992925550101", text: "StroyBazaar code: 123456", confidential: true });
    const row = await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } });
    expect(row).toMatchObject({ text: "StroyBazaar code: ••••", caller: "auth-api", purpose: "signup_code", status: "sent", providerMessageId: "sms-1" });
    expect(Number(row.cost)).toBe(0.05);
  });

  it("keeps the text of an ordinary message", async () => {
    const res = await http().post("/v1/messages").set(KEY).send(sms({ purpose: "test", text: "Order 12345 is ready", confidential: false })).expect(201);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({ text: "Order 12345 is ready", confidential: false });
  });

  it("sends an email to the lowercased address and prices it at the email price", async () => {
    const res = await http()
      .post("/v1/messages")
      .set(KEY)
      .send({ channel: "email", to: { email: "A@Example.COM" }, purpose: "test", subject: "StroyBazaar code: 123456", text: "Your StroyBazaar code is 123456.", confidential: true, userId: "u1" })
      .expect(201);
    expect(emailSent[0]).toMatchObject({ to: "a@example.com", subject: "StroyBazaar code: 123456", text: "Your StroyBazaar code is 123456." });
    const row = await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } });
    expect(row).toMatchObject({ recipient: "a@example.com", subject: "StroyBazaar code: ••••", text: "Your StroyBazaar code is ••••.", userId: "u1" });
    expect(res.body.messages[0].providerCode).toBe(false);
    expect(Number(row.cost)).toBe(0);
  });

  it("refuses an SMS to a number the provider doesn't serve, and writes nothing", async () => {
    const res = await http().post("/v1/messages").set(KEY).send(sms({ to: { phone: "+79161234567" } })).expect(422);
    expect(res.body.code).toBe("COUNTRY_NOT_SERVED");
    expect(smsSent).toEqual([]);
    expect(await prisma.message.count()).toBe(0);
  });

  it("refuses a phone that isn't E.164", async () => {
    await http().post("/v1/messages").set(KEY).send(sms({ to: { phone: "+992 92 555 0101" } })).expect(422);
  });

  it("refuses an unknown purpose", async () => {
    await http().post("/v1/messages").set(KEY).send(sms({ purpose: "marketing" })).expect(422);
    // Sign-in is by phone only: there are no email sign-in codes.
    for (const purpose of ["email_login_code", "email_link_code"]) {
      await http().post("/v1/messages").set(KEY).send(sms({ purpose })).expect(422);
    }
  });

  it("retries a retriable failure once with the same id", async () => {
    fakeSms.nextError = new ProviderError("113", "Unable to connect to smsc host.", true);
    const res = await http().post("/v1/messages").set(KEY).send(sms()).expect(201);
    expect(smsSent.map((s) => s.id)).toEqual([res.body.messages[0].id, res.body.messages[0].id]);
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ status: "sent", errorCode: null });
  });

  it("doesn't retry a fatal failure; records it and answers NOT_SENT", async () => {
    fakeSms.nextError = new ProviderError("119", "Balance overdraft limit has reached.", false);
    const res = await http().post("/v1/messages").set(KEY).send(sms()).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false, maybeSent: false } });
    expect(smsSent).toHaveLength(1);
    const row = await prisma.message.findFirstOrThrow();
    expect(row).toMatchObject({ status: "failed", errorCode: "119", errorMessage: "Balance overdraft limit has reached." });
    expect(Number(row.cost)).toBe(0);
  });

  it("says the message may have gone out when every attempt timed out", async () => {
    fakeSms.failAlways = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const res = await http().post("/v1/messages").set(KEY).send(sms()).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: true, maybeSent: true } });
    expect(smsSent).toHaveLength(2);
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ status: "failed", errorCode: "TIMEOUT" });
  });

  it("counts a thrown network error as retriable", async () => {
    fakeSms.nextError = new TypeError("fetch failed");
    await http().post("/v1/messages").set(KEY).send(sms()).expect(201);
    expect(smsSent).toHaveLength(2);
  });

  it("a Telegram code is logged masked, free, by provider telegram", async () => {
    const res = await http().post("/v1/messages").set(KEY).send(telegram({ userId: "u1" })).expect(201);
    expect(res.body.messages).toEqual([
      expect.objectContaining({ channel: "telegram", status: "sent", provider: "telegram", parts: 1, recipient: "987654321" }),
    ]);
    expect(telegramSent).toEqual([{ id: res.body.messages[0].id, chatId: "987654321", text: "StroyBazaar code: 123456" }]);
    const row = await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } });
    expect(row).toMatchObject({
      channel: "telegram",
      text: "StroyBazaar code: ••••",
      caller: "auth-api",
      purpose: "login_code",
      userId: "u1",
      status: "sent",
      providerMessageId: "tg-1",
    });
    expect(Number(row.cost)).toBe(0);
  });

  it("keeps the text of a Telegram notice", async () => {
    const text = "Sign-in codes for your StroyBazaar account no longer come to this chat.";
    const res = await http().post("/v1/messages").set(KEY).send(telegram({ purpose: "telegram_notice", text, confidential: false })).expect(201);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({ text, purpose: "telegram_notice" });
  });

  it("refuses a chat id that isn't a number", async () => {
    await http().post("/v1/messages").set(KEY).send(telegram({ to: { chatId: "@someone" } })).expect(422);
    expect(telegramSent).toEqual([]);
  });

  it("a blocked bot: 502 NOT_SENT, not retried", async () => {
    fakeTelegram.nextError = new ProviderError("TELEGRAM_BLOCKED", "Forbidden: bot was blocked by the user", false);
    const res = await http().post("/v1/messages").set(KEY).send(telegram()).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false, maybeSent: false } });
    expect(telegramSent).toHaveLength(1);
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ channel: "telegram", status: "failed", errorCode: "TELEGRAM_BLOCKED" });
  });

  it("no bot token: 502 NOT_SENT, not retriable", async () => {
    const app = createApp({ providers: { ...providers, telegram: notConfiguredTelegram }, serviceKeys: new Map([["k-auth", "auth-api"]]) });
    const res = await request(app).post("/v1/messages").set(KEY).send(telegram()).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false, maybeSent: false } });
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ channel: "telegram", provider: "none", status: "failed", errorCode: "NOT_CONFIGURED" });
  });

  it("serves docs and health", async () => {
    await http().get("/health").expect(200, { status: "ok", service: "message-api" });
    const doc = (await http().get("/openapi.json").expect(200)).body;
    expect(Object.keys(doc.paths)).toContain("/messages");
  });
});

describe("codes through Twilio Verify", () => {
  const CODE = { to: { phone: "+12895550101" }, purpose: "login_code", oneTimeCode: true };

  it("an SMS marked oneTimeCode goes through Verify when the number's provider has it", async () => {
    const res = await verifyHttp().post("/v1/messages").set(KEY).send(sms(CODE)).expect(201);
    expect(res.body.messages).toEqual([expect.objectContaining({ provider: "twilio", status: "sent", providerCode: true })]);
    expect(verifyStarted).toEqual(["+12895550101"]);
    expect(smsSent).toEqual([]);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({
      text: "Twilio Verify code",
      confidential: true,
      providerMessageId: "VE1",
      providerCode: true,
      parts: 1,
      status: "sent",
      purpose: "login_code",
      recipient: "+12895550101",
    });
  });

  it("without oneTimeCode the text is sent, even through Twilio", async () => {
    const res = await verifyHttp()
      .post("/v1/messages")
      .set(KEY)
      .send(sms({ to: { phone: "+12895550101" } }))
      .expect(201);
    expect(res.body.messages[0]).toMatchObject({ provider: "twilio", providerCode: false });
    expect(smsSent[0]).toMatchObject({ phone: "+12895550101", text: "StroyBazaar code: 123456" });
    expect(verifyStarted).toEqual([]);
  });

  it("oneTimeCode through a provider without Verify sends the text", async () => {
    const res = await http().post("/v1/messages").set(KEY).send(sms({ oneTimeCode: true })).expect(201);
    expect(res.body.messages[0]).toMatchObject({ provider: "fake", providerCode: false });
    expect(smsSent[0]).toMatchObject({ phone: "+992925550101", text: "StroyBazaar code: 123456" });
  });

  it("Twilio's 429 on a Verify start is tried once more", async () => {
    fakeVerify.nextError = new ProviderError("20429", "Too many requests", true);
    const res = await verifyHttp().post("/v1/messages").set(KEY).send(sms(CODE)).expect(201);
    expect(res.body.messages[0]).toMatchObject({ status: "sent", providerCode: true });
    expect(verifyStarted).toHaveLength(2);
  });

  it("a Verify start that can't reach Twilio is not sent and not maybe sent", async () => {
    fakeVerify.failAlways = new ProviderError("VERIFY_UNREACHABLE", "socket hang up", false);
    const res = await verifyHttp().post("/v1/messages").set(KEY).send(sms(CODE)).expect(502);
    expect(res.body).toMatchObject({ code: "NOT_SENT", details: { retriable: false, maybeSent: false } });
    expect(verifyStarted).toHaveLength(1);
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ status: "failed", errorCode: "VERIFY_UNREACHABLE", providerCode: true });
  });

  it("a refused Verify start is logged with Twilio's error", async () => {
    fakeVerify.failAlways = new ProviderError("60200", "Invalid parameter `To`", false);
    await verifyHttp().post("/v1/messages").set(KEY).send(sms(CODE)).expect(502);
    expect(await prisma.message.findFirstOrThrow()).toMatchObject({ status: "failed", errorCode: "60200", errorMessage: "Invalid parameter `To`" });
  });
});

import { prisma, type MessageChannel, type MessageStatus, type User } from "@stroybazaar/db";
import { signAccessToken, tajikDayStart } from "@stroybazaar/server";
import { tajikToday } from "@stroybazaar/shared";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { consoleSms } from "../src/providers/console";
import { bearer, fakeEmail, fakePush, fakeSms, http, KEY, providers, resetDatabase, sms } from "./helpers";

let admin: User;
let adminToken: string;
let buyerToken: string;

beforeEach(async () => {
  await resetDatabase();
  admin = await prisma.user.create({ data: { phone: "+992900000001", role: "admin", name: "Dilnoza" } });
  const buyer = await prisma.user.create({ data: { phone: "+992925550199" } });
  adminToken = (await signAccessToken(admin.id, admin.tokenVersion)).token;
  buyerToken = (await signAccessToken(buyer.id, buyer.tokenVersion)).token;
});

async function row(channel: MessageChannel, status: MessageStatus, extra: Record<string, unknown> = {}) {
  return prisma.message.create({
    data: {
      channel,
      provider: "fake",
      purpose: "signup_code",
      caller: "auth-api",
      recipient: channel === "email" ? "a@example.com" : "+992925550101",
      text: "StroyBazaar code: ••••",
      status,
      cost: 0,
      ...extra,
    },
  });
}

const monthStart = () => tajikDayStart(`${tajikToday().slice(0, 7)}-01`);

describe("admin", () => {
  it("is for admins only", async () => {
    for (const path of ["/v1/admin/overview", "/v1/admin/messages", "/v1/admin/settings"]) {
      await http().get(path).expect(401);
      await http().get(path).set(bearer(buyerToken)).expect(403);
    }
    await http().post("/v1/admin/test").set(bearer(buyerToken)).send({ channel: "sms", phone: "+992925550101", text: "Hi" }).expect(403);
    // A service key isn't an admin.
    await http().get("/v1/admin/overview").set(KEY).expect(401);
  });

  it("totals this month's messages, failures and cost per channel, and says which provider each uses", async () => {
    await row("sms", "sent", { cost: 0.05 });
    await row("sms", "delivered", { cost: 0.05 });
    await row("sms", "failed");
    await row("email", "sent");
    await row("sms", "sent", { cost: 0.05, createdAt: new Date(monthStart().getTime() - 60_000) });

    const res = await http().get("/v1/admin/overview").set(bearer(adminToken)).expect(200);
    expect(res.body.channels).toEqual([
      { channel: "sms", provider: "fake", logOnly: false, month: { count: 3, failed: 1, cost: 0.1 } },
      { channel: "email", provider: "fake", logOnly: false, month: { count: 1, failed: 0, cost: 0 } },
      { channel: "push", provider: "fake", logOnly: false, month: { count: 0, failed: 0, cost: 0 } },
    ]);
    expect(res.body.balance).toBeNull();
  });

  it("reports log only for console providers, and the balance when the SMS provider has one", async () => {
    const consoleApp = createApp({ providers: { sms: consoleSms, email: fakeEmail, push: fakePush }, serviceKeys: new Map() });
    const logOnly = await request(consoleApp).get("/v1/admin/overview").set(bearer(adminToken)).expect(200);
    expect(logOnly.body.channels[0]).toMatchObject({ channel: "sms", provider: "console", logOnly: true });
    expect(logOnly.body.balance).toBeNull();

    const withBalance = createApp({ providers: { ...providers, sms: { ...fakeSms, balance: async () => ({ amount: 42, currency: "USD" }) } }, serviceKeys: new Map() });
    expect((await request(withBalance).get("/v1/admin/overview").set(bearer(adminToken)).expect(200)).body.balance).toEqual({
      provider: "fake",
      amount: 42,
      currency: "USD",
    });

    const failingBalance = createApp({
      providers: {
        ...providers,
        sms: {
          ...fakeSms,
          balance: async () => {
            throw new TypeError("fetch failed");
          },
        },
      },
      serviceKeys: new Map(),
    });
    expect((await request(failingBalance).get("/v1/admin/overview").set(bearer(adminToken)).expect(200)).body.balance).toBeNull();
  });

  it("lists messages newest first, filtered and searched", async () => {
    // 2026-12-26 23:59 and 2026-12-27 00:30 in Tajikistan.
    const late = await row("sms", "failed", { createdAt: new Date("2026-12-26T18:59:00Z"), errorCode: "119", errorMessage: "No balance" });
    const early = await row("sms", "failed", { createdAt: new Date("2026-12-26T19:30:00Z"), recipient: "+992935550202" });
    const email = await row("email", "sent", { createdAt: new Date("2026-12-27T10:00:00Z"), subject: "StroyBazaar code: ••••", cost: 0.01 });

    const all = await http().get("/v1/admin/messages").set(bearer(adminToken)).expect(200);
    expect(all.body).toMatchObject({ total: 3, page: 1, pageSize: 50 });
    expect(all.body.items.map((m: { id: string }) => m.id)).toEqual([email.id, early.id, late.id]);
    expect(all.body.items[0]).toEqual({
      id: email.id,
      createdAt: "2026-12-27T10:00:00.000Z",
      channel: "email",
      provider: "fake",
      purpose: "signup_code",
      caller: "auth-api",
      userId: null,
      recipient: "a@example.com",
      text: "StroyBazaar code: ••••",
      subject: "StroyBazaar code: ••••",
      title: null,
      status: "sent",
      parts: 1,
      cost: 0.01,
      errorCode: null,
      errorMessage: null,
    });

    const failedSms = await http().get("/v1/admin/messages?channel=sms&status=failed").set(bearer(adminToken)).expect(200);
    expect(failedSms.body.items.map((m: { id: string }) => m.id)).toEqual([early.id, late.id]);

    const searched = await http().get("/v1/admin/messages?q=5550101").set(bearer(adminToken)).expect(200);
    expect(searched.body.items.map((m: { id: string }) => m.id)).toEqual([late.id]);

    const day = await http().get("/v1/admin/messages?from=2026-12-27&to=2026-12-27").set(bearer(adminToken)).expect(200);
    expect(day.body.items.map((m: { id: string }) => m.id)).toEqual([email.id, early.id]);

    const before = await http().get("/v1/admin/messages?to=2026-12-26").set(bearer(adminToken)).expect(200);
    expect(before.body.items.map((m: { id: string }) => m.id)).toEqual([late.id]);

    const page2 = await http().get("/v1/admin/messages?page=2&pageSize=2").set(bearer(adminToken)).expect(200);
    expect(page2.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(page2.body.items.map((m: { id: string }) => m.id)).toEqual([late.id]);

    await http().get("/v1/admin/messages?pageSize=201").set(bearer(adminToken)).expect(422);
    await http().get("/v1/admin/messages?from=27-12-2026").set(bearer(adminToken)).expect(422);
  });

  it("saves prices, and later sends cost the new price", async () => {
    const defaults = await http().get("/v1/admin/settings").set(bearer(adminToken)).expect(200);
    expect(defaults.body).toEqual({ smsPartPrice: 0.05, twilioSmsPartPrice: 0, telnyxSmsPartPrice: 0, emailPrice: 0, updatedAt: null, updatedBy: null });

    const saved = await http()
      .put("/v1/admin/settings")
      .set(bearer(adminToken))
      .send({ smsPartPrice: 0.07, twilioSmsPartPrice: 0.3, telnyxSmsPartPrice: 0.2, emailPrice: 0.01 })
      .expect(200);
    expect(saved.body).toMatchObject({
      smsPartPrice: 0.07,
      twilioSmsPartPrice: 0.3,
      telnyxSmsPartPrice: 0.2,
      emailPrice: 0.01,
      updatedBy: { id: admin.id, name: "Dilnoza", phone: "+992900000001" },
    });

    const sent = await http().post("/v1/messages").set(KEY).send(sms()).expect(201);
    expect(Number((await prisma.message.findUniqueOrThrow({ where: { id: sent.body.messages[0].id } })).cost)).toBe(0.07);

    const read = await http().get("/v1/admin/settings").set(bearer(adminToken)).expect(200);
    expect(read.body.updatedBy.id).toBe(admin.id);
    expect(read.body.updatedAt).toEqual(expect.any(String));

    await http()
      .put("/v1/admin/settings")
      .set(bearer(adminToken))
      .send({ smsPartPrice: -1, twilioSmsPartPrice: 0, telnyxSmsPartPrice: 0, emailPrice: 0 })
      .expect(422);
    await http().put("/v1/admin/settings").set(bearer(adminToken)).send({ smsPartPrice: 0.05, telnyxSmsPartPrice: 0, emailPrice: 0 }).expect(422);
  });

  it("prices each SMS at the price of the provider that sent it", async () => {
    await http()
      .put("/v1/admin/settings")
      .set(bearer(adminToken))
      .send({ smsPartPrice: 0.05, twilioSmsPartPrice: 0.3, telnyxSmsPartPrice: 0.2, emailPrice: 0 })
      .expect(200);
    const serviceKeys = new Map([["k-auth", "auth-api"]]);
    const logged = [];
    for (const sender of [{ ...fakeSms, name: "twilio" }, { ...fakeSms, name: "telnyx" }, fakeSms]) {
      const app = createApp({ providers: { ...providers, sms: sender }, serviceKeys });
      const sent = await request(app).post("/v1/messages").set(KEY).send(sms()).expect(201);
      const row = await prisma.message.findUniqueOrThrow({ where: { id: sent.body.messages[0].id } });
      logged.push([row.provider, Number(row.cost)]);
    }
    expect(logged).toEqual([
      ["twilio", 0.3],
      ["telnyx", 0.2],
      ["fake", 0.05],
    ]);
  });

  it("sends a test SMS as the admin", async () => {
    const res = await http()
      .post("/v1/admin/test")
      .set(bearer(adminToken))
      .send({ channel: "sms", phone: "+992925550101", text: "Hello" })
      .expect(201);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({
      purpose: "test",
      caller: `admin:${admin.id}`,
      text: "Hello",
    });
  });

  it("sends a test email with the test subject, and passes on refusals", async () => {
    const res = await http().post("/v1/admin/test").set(bearer(adminToken)).send({ channel: "email", email: "Ops@Example.com", text: "Hello" }).expect(201);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: res.body.messages[0].id } })).toMatchObject({
      recipient: "ops@example.com",
      subject: "StroyBazaar test",
    });
    const push = await http().post("/v1/admin/test").set(bearer(adminToken)).send({ channel: "push", userId: admin.id, text: "Hello" }).expect(422);
    expect(push.body.code).toBe("NO_DEVICES");
    const abroad = await http().post("/v1/admin/test").set(bearer(adminToken)).send({ channel: "sms", phone: "+79161234567", text: "Hello" }).expect(422);
    expect(abroad.body.code).toBe("COUNTRY_NOT_SERVED");
  });
});

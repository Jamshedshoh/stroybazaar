import { prisma, type MessageChannel, type MessageStatus, type User } from "@stroybazaar/db";
import { signAccessToken, tajikDayStart } from "@stroybazaar/server";
import { tajikToday } from "@stroybazaar/shared";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { consoleSms } from "../src/providers/console";
import type { Providers, SmsOption, SmsProvider } from "../src/providers/types";
import { bearer, fakeEmail, fakePush, fakeSms, fakeTelegram, http, KEY, providers, resetDatabase, sms } from "./helpers";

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
    await row("telegram", "sent");
    await row("sms", "sent", { cost: 0.05, createdAt: new Date(monthStart().getTime() - 60_000) });

    const res = await http().get("/v1/admin/overview").set(bearer(adminToken)).expect(200);
    expect(res.body.channels).toEqual([
      { channel: "sms", provider: "fake", logOnly: false, month: { count: 3, failed: 1, cost: 0.1 } },
      { channel: "email", provider: "fake", logOnly: false, month: { count: 1, failed: 0, cost: 0 } },
      { channel: "push", provider: "fake", logOnly: false, month: { count: 0, failed: 0, cost: 0 } },
      { channel: "telegram", provider: "telegram", logOnly: false, month: { count: 1, failed: 0, cost: 0 } },
    ]);
    expect(res.body.balance).toBeNull();
  });

  it("reports log only for console providers, and the balance when the SMS provider has one", async () => {
    const consoleApp = createApp({ providers: { sms: consoleSms, email: fakeEmail, push: fakePush, telegram: fakeTelegram }, serviceKeys: new Map() });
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
    expect(defaults.body).toEqual({ smsPartPrice: 0.05, twilioSmsPartPrice: 0, emailPrice: 0, updatedAt: null, updatedBy: null });

    const saved = await http()
      .put("/v1/admin/settings")
      .set(bearer(adminToken))
      .send({ smsPartPrice: 0.07, twilioSmsPartPrice: 0.3, emailPrice: 0.01 })
      .expect(200);
    expect(saved.body).toMatchObject({
      smsPartPrice: 0.07,
      twilioSmsPartPrice: 0.3,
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
      .send({ smsPartPrice: -1, twilioSmsPartPrice: 0, emailPrice: 0 })
      .expect(422);
    await http().put("/v1/admin/settings").set(bearer(adminToken)).send({ smsPartPrice: 0.05, emailPrice: 0 }).expect(422);
  });

  it("prices each SMS at the price of the provider that sent it", async () => {
    await http()
      .put("/v1/admin/settings")
      .set(bearer(adminToken))
      .send({ smsPartPrice: 0.05, twilioSmsPartPrice: 0.3, emailPrice: 0 })
      .expect(200);
    const serviceKeys = new Map([["k-auth", "auth-api"]]);
    const logged = [];
    for (const sender of [{ ...fakeSms, name: "twilio" }, fakeSms]) {
      const app = createApp({ providers: { ...providers, sms: sender }, serviceKeys });
      const sent = await request(app).post("/v1/messages").set(KEY).send(sms()).expect(201);
      const row = await prisma.message.findUniqueOrThrow({ where: { id: sent.body.messages[0].id } });
      logged.push([row.provider, Number(row.cost)]);
    }
    expect(logged).toEqual([
      ["twilio", 0.3],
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

describe("SMS provider switch", () => {
  const serviceKeys = new Map([["k-auth", "auth-api"]]);
  const oson: SmsProvider = { ...fakeSms, name: "osonsms", balance: async () => ({ amount: 125.5, currency: "TJS" }) };
  const twilio: SmsProvider = { ...fakeSms, name: "twilio", balance: async () => ({ amount: 12.35, currency: "USD" }) };
  const twilioNotSetUp: SmsOption = { name: "twilio", provider: null, missing: ["TWILIO_FROM"] };
  const appWith = (options: SmsOption[], sms: SmsProvider = oson) => {
    const p: Providers = { ...providers, sms, smsOptions: options };
    return createApp({ providers: p, serviceKeys });
  };
  const switchable = (twilioProvider: SmsProvider = twilio) =>
    appWith([{ name: "osonsms", provider: oson, missing: [] }, { name: "twilio", provider: twilioProvider, missing: [] }]);
  const withoutTwilio = () => appWith([{ name: "osonsms", provider: oson, missing: [] }, twilioNotSetUp]);
  const overview = async (app: ReturnType<typeof createApp>) => (await request(app).get("/v1/admin/overview").set(bearer(adminToken)).expect(200)).body;
  const sendSms = async (app: ReturnType<typeof createApp>) => {
    const sent = await request(app).post("/v1/messages").set(KEY).send(sms()).expect(201);
    return prisma.message.findUniqueOrThrow({ where: { id: sent.body.messages[0].id } });
  };

  it("lists each provider with its balance", async () => {
    expect((await overview(switchable())).smsProviders).toEqual({
      active: "osonsms",
      options: [
        { name: "osonsms", ready: true, missing: [], balance: { amount: 125.5, currency: "TJS" } },
        { name: "twilio", ready: true, missing: [], balance: { amount: 12.35, currency: "USD" } },
      ],
      chosen: null,
      changedAt: null,
      changedBy: null,
      otherCountries: { chosen: null, active: null, changedAt: null, changedBy: null },
      reach: ["tj"],
    });

    const failing: SmsProvider = {
      ...twilio,
      balance: async () => {
        throw new TypeError("fetch failed");
      },
    };
    const options = (await overview(switchable(failing))).smsProviders.options;
    expect(options.map((o: { balance: unknown }) => o.balance)).toEqual([{ amount: 125.5, currency: "TJS" }, null]);
  });

  it("switches SMS to another ready provider for the next SMS", async () => {
    const app = switchable();
    const res = await request(app).put("/v1/admin/sms-provider").set(bearer(adminToken)).send({ provider: "twilio" }).expect(200);
    expect(res.body).toMatchObject({ active: "twilio", chosen: "twilio", changedBy: { id: admin.id, name: "Dilnoza" } });
    expect(res.body.changedAt).toEqual(expect.any(String));

    expect((await sendSms(app)).provider).toBe("twilio");
    const after = await overview(app);
    expect(after.channels[0]).toMatchObject({ channel: "sms", provider: "twilio", logOnly: false });
    expect(after.smsProviders).toMatchObject({ active: "twilio", changedBy: { id: admin.id } });
    // A switch is not a price change.
    expect((await request(app).get("/v1/admin/settings").set(bearer(adminToken)).expect(200)).body).toMatchObject({ updatedAt: null, updatedBy: null });
  });

  it("refuses a provider that isn't set up, and names that can't be chosen", async () => {
    const app = withoutTwilio();
    const res = await request(app).put("/v1/admin/sms-provider").set(bearer(adminToken)).send({ provider: "twilio" }).expect(422);
    expect(res.body.code).toBe("PROVIDER_NOT_READY");
    expect(res.body.message).toContain("TWILIO_FROM");
    await request(app).put("/v1/admin/sms-provider").set(bearer(adminToken)).send({ provider: "console" }).expect(422);
    for (const provider of ["nope", "telnyx"]) {
      await request(app).put("/v1/admin/sms-provider").set(bearer(adminToken)).send({ provider }).expect(422);
    }
    expect((await overview(app)).smsProviders.active).toBe("osonsms");
  });

  it("lets only admins switch", async () => {
    const app = switchable();
    await request(app).put("/v1/admin/sms-provider").set(bearer(buyerToken)).send({ provider: "twilio" }).expect(403);
    await request(app).put("/v1/admin/sms-provider").send({ provider: "twilio" }).expect(401);
  });

  it("falls back to SMS_PROVIDER's provider when the chosen one is no longer ready", async () => {
    await request(switchable()).put("/v1/admin/sms-provider").set(bearer(adminToken)).send({ provider: "twilio" }).expect(200);
    // message-api restarted after Twilio's settings were removed from .env.
    const restarted = appWith([{ name: "osonsms", provider: oson, missing: [] }, twilioNotSetUp]);
    expect((await sendSms(restarted)).provider).toBe("osonsms");
    // The page must say what was chosen, not only what is in use: the choice comes back with Twilio's settings.
    expect((await overview(restarted)).smsProviders).toMatchObject({ active: "osonsms", chosen: "twilio", changedBy: { id: admin.id } });
  });

  it("a saved choice of a provider that no longer exists counts as none", async () => {
    const choice = { id: 1, provider: "telnyx", changedById: admin.id };
    await prisma.smsProviderChoice.create({ data: choice });
    await prisma.smsOtherCountriesChoice.create({ data: choice });
    const app = switchable();
    expect((await sendSms(app)).provider).toBe("osonsms");
    expect((await overview(app)).smsProviders).toMatchObject({ active: "osonsms", chosen: null, otherCountries: { chosen: null, active: null } });
  });

  it("choosing Twilio for other countries: Uzbek SMS go through it, Tajik ones stay on the main provider", async () => {
    const app = switchable({ ...twilio, serves: () => true });
    const res = await request(app).put("/v1/admin/sms-other-countries").set(bearer(adminToken)).send({ provider: "twilio" }).expect(200);
    expect(res.body).toMatchObject({ chosen: "twilio", active: "twilio", changedBy: { id: admin.id } });
    const uzbek = await request(app).post("/v1/messages").set(KEY).send(sms({ to: { phone: "+998901234567" } })).expect(201);
    expect((await prisma.message.findUniqueOrThrow({ where: { id: uzbek.body.messages[0].id } })).provider).toBe("twilio");
    expect((await sendSms(app)).provider).toBe("osonsms");
    expect((await overview(app)).smsProviders).toMatchObject({ otherCountries: { chosen: "twilio", active: "twilio" }, reach: expect.arrayContaining(["tj", "uz", "ca"]) });
  });

  it("a provider that isn't set up can't be chosen for other countries", async () => {
    const app = withoutTwilio();
    const res = await request(app).put("/v1/admin/sms-other-countries").set(bearer(adminToken)).send({ provider: "twilio" }).expect(422);
    expect(res.body.code).toBe("PROVIDER_NOT_READY");
    await request(app).put("/v1/admin/sms-other-countries").set(bearer(adminToken)).send({ provider: "osonsms" }).expect(422);
    await request(app).put("/v1/admin/sms-other-countries").set(bearer(buyerToken)).send({ provider: "twilio" }).expect(403);
    const none = await request(app).put("/v1/admin/sms-other-countries").set(bearer(adminToken)).send({ provider: null }).expect(200);
    expect(none.body).toMatchObject({ chosen: null, active: null });
  });
});

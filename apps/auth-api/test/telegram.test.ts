import { prisma } from "@stroybazaar/db";
import { telegramLinkHash } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { MessageNotSent } from "../src/message-api";
import { bearer, captureSms, captureTelegram, failNextTelegram, http, login, resetDatabase, seedAccounts, sentTelegram, setPassword, TEST_PASSWORD } from "./helpers";

const BUYER = "+992925550101";
const ADMIN = "+992900000009";
const NOT_CONNECTED = { available: true, connected: false, name: null, connectedAt: null };

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
});

/** Signs in with a password (no code: the seeded phones are verified and the sign-in switch is off). */
async function signIn(phone = BUYER) {
  await setPassword(phone, TEST_PASSWORD);
  return login(phone);
}

const connect = (userId: string, values: Partial<{ chatId: string; name: string; language: "en" | "ru" | "tj"; connectedAt: Date }> = {}) =>
  prisma.telegramSignIn.create({ data: { userId, chatId: "555000111", name: "Ali", language: "en", ...values } });

describe("Telegram connection", () => {
  it("signed out: 401", async () => {
    await http().get("/v1/auth/telegram").expect(401);
    await http().post("/v1/auth/telegram/link").send({ language: "en" }).expect(401);
    await http().post("/v1/auth/telegram/disconnect").expect(401);
  });

  it("status: available, not connected", async () => {
    const { token } = await signIn();
    const res = await http().get("/v1/auth/telegram").set(bearer(token)).expect(200);
    expect(res.body).toEqual(NOT_CONNECTED);
  });

  it("status: unavailable without a bot username", async () => {
    const { token } = await signIn();
    const off = createApp({ sms: captureSms, telegram: captureTelegram, telegramBotUsername: null, otpRateLimit: 1000, loginRateLimit: 1000 });
    const res = await request(off).get("/v1/auth/telegram").set(bearer(token)).expect(200);
    expect(res.body).toEqual({ ...NOT_CONNECTED, available: false });
  });

  it("a link is a t.me URL with a one-time token, and only its hash is stored", async () => {
    const { token, user } = await signIn();
    const res = await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "tj" }).expect(200);
    expect(res.body).toEqual({ url: expect.stringMatching(/^https:\/\/t\.me\/sb_test_bot\?start=[A-Za-z0-9_-]{32}$/), expiresIn: 600 });

    const linkToken = res.body.url.split("start=")[1];
    const row = await prisma.telegramLinkToken.findFirstOrThrow();
    expect(row).toMatchObject({ userId: user.id, language: "tj", tokenHash: telegramLinkHash(linkToken), usedAt: null });
    expect(JSON.stringify(row)).not.toContain(linkToken);
    expect(Math.abs(row.expiresAt.getTime() - (Date.now() + 600_000))).toBeLessThan(10_000);

    const again = await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "tj" }).expect(200);
    expect(again.body.url).not.toBe(res.body.url);
  });

  it("a link needs a language the sites speak", async () => {
    const { token } = await signIn();
    await http().post("/v1/auth/telegram/link").set(bearer(token)).send({}).expect(422);
    await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "de" }).expect(422);
  });

  it("no link without a bot username: 503 TELEGRAM_OFF", async () => {
    const { token } = await signIn();
    const off = createApp({ sms: captureSms, telegram: captureTelegram, telegramBotUsername: null, otpRateLimit: 1000, loginRateLimit: 1000 });
    const res = await request(off).post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "en" }).expect(503);
    expect(res.body.code).toBe("TELEGRAM_OFF");
    expect(await prisma.telegramLinkToken.count()).toBe(0);
  });

  it("at most 5 links per 10 minutes: 429", async () => {
    const { token } = await signIn();
    for (let i = 0; i < 5; i++) await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "en" }).expect(200);
    const res = await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "en" }).expect(429);
    expect(res.body.code).toBe("TOO_MANY_LINKS");

    // Another account has its own limit, and older links stop counting.
    const admin = await signIn(ADMIN);
    await http().post("/v1/auth/telegram/link").set(bearer(admin.token)).send({ language: "en" }).expect(200);
    await prisma.telegramLinkToken.updateMany({ data: { createdAt: new Date(Date.now() - 11 * 60_000) } });
    await http().post("/v1/auth/telegram/link").set(bearer(token)).send({ language: "en" }).expect(200);
  });

  it("status shows the connected name and date", async () => {
    const { token, user } = await signIn();
    await connect(user.id, { name: "Ali Karimov", connectedAt: new Date("2026-12-01T10:00:00Z") });
    const res = await http().get("/v1/auth/telegram").set(bearer(token)).expect(200);
    expect(res.body).toEqual({ available: true, connected: true, name: "Ali Karimov", connectedAt: "2026-12-01T10:00:00.000Z" });
  });

  it("disconnect removes the connection and tells the chat in its language", async () => {
    const { token, user } = await signIn();
    await connect(user.id, { chatId: "555000111", language: "ru" });
    const res = await http().post("/v1/auth/telegram/disconnect").set(bearer(token)).expect(200);
    expect(res.body).toEqual(NOT_CONNECTED);
    expect(await prisma.telegramSignIn.count()).toBe(0);
    expect(sentTelegram).toEqual([
      {
        chatId: "555000111",
        message: "StroyBazaar: коды для входа в аккаунт +992 ••• 0101 больше не приходят в этот чат.",
        meta: { purpose: "telegram_notice", userId: user.id, confidential: false },
      },
    ]);
  });

  it("disconnecting without a connection tells nobody", async () => {
    const { token } = await signIn();
    await http().post("/v1/auth/telegram/disconnect").set(bearer(token)).expect(200);
    expect(sentTelegram).toEqual([]);
  });

  it("a notice that fails still disconnects", async () => {
    const { token, user } = await signIn();
    await connect(user.id);
    failNextTelegram(new MessageNotSent("NOT_SENT", "The message could not be sent."));
    await http().post("/v1/auth/telegram/disconnect").set(bearer(token)).expect(200);
    expect(await prisma.telegramSignIn.count()).toBe(0);
  });

  it("disconnecting leaves other accounts' connections, even to the same chat", async () => {
    const { token, user } = await signIn();
    const admin = await signIn(ADMIN);
    await connect(user.id, { chatId: "555000111" });
    await connect(admin.user.id, { chatId: "555000111" });
    await http().post("/v1/auth/telegram/disconnect").set(bearer(token)).expect(200);
    expect(await prisma.telegramSignIn.findMany({ select: { userId: true } })).toEqual([{ userId: admin.user.id }]);
  });
});

import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { MessageNotSent } from "../src/message-api";
import {
  BOT_USERNAME,
  captureTelegram,
  failNextTelegram,
  http,
  lastCodeFor,
  lastTelegramCodeFor,
  resetDatabase,
  seedAccounts,
  sent,
  sentTelegram,
  setPassword,
  setSwitches,
} from "./helpers";

const BUYER = "+992925550101";
const PASSWORD = "Cement-yard-2026";
const NEW_PASSWORD = "Brick-house-2027";

const passwordLogin = (phone = BUYER, password = PASSWORD, app = "buyer") =>
  http().post("/v1/auth/password/login").send({ phone, password, app });
const verifyCode = (challengeToken: string, code: string) =>
  http().post("/v1/auth/password/login/verify").send({ challengeToken, code });
const unverify = (phone = BUYER) => prisma.user.update({ where: { phone }, data: { phoneVerifiedAt: null } });
const verifiedAt = async (phone = BUYER) => (await prisma.user.findUniqueOrThrow({ where: { phone } })).phoneVerifiedAt;

beforeEach(async () => {
  await resetDatabase();
  await seedAccounts();
  await setPassword(BUYER, PASSWORD);
});

describe("sign-in code step", () => {
  it("verified user, default switches: password only", async () => {
    const res = await passwordLogin().expect(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(sent).toEqual([]);
  });

  it("unverified user, sign-up code on: one code, then password only", async () => {
    await unverify();
    const first = await passwordLogin().expect(200);
    expect(first.body).toEqual({ codeRequired: true, challengeToken: expect.any(String), expiresIn: 300, to: "+992*****0101", channel: "sms" });
    expect(first.body.token).toBeUndefined();
    expect(sent).toHaveLength(1);

    const verified = await verifyCode(first.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    expect(verified.body).toMatchObject({ tokenType: "Bearer", user: { phone: BUYER } });
    expect(await verifiedAt()).toBeInstanceOf(Date);

    expect((await passwordLogin().expect(200)).body.token).toEqual(expect.any(String));
    expect(sent).toHaveLength(1);
  });

  it("unverified user, both switches off: password only", async () => {
    await unverify();
    await setSwitches({ signUpCode: false, signInCode: false });
    expect((await passwordLogin().expect(200)).body.token).toEqual(expect.any(String));
    expect(sent).toEqual([]);
  });

  it("sign-in code on: every sign-in needs a code, verified or not", async () => {
    await setSwitches({ signInCode: true });
    for (let i = 0; i < 2; i++) {
      const res = await passwordLogin().expect(200);
      expect(res.body.codeRequired).toBe(true);
      await verifyCode(res.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    }
    expect(sent).toHaveLength(2);
  });

  it("wrong password never sends a code", async () => {
    await setSwitches({ signInCode: true });
    await passwordLogin(BUYER, "Not-the-password-1").expect(401);
    expect(sent).toEqual([]);
  });

  it("a wrong code is refused with OTP_INVALID", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    const code = lastCodeFor(BUYER);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await verifyCode(challengeToken, wrong).expect(401)).body.code).toBe("OTP_INVALID");
  });

  it("challenge token can't be used as a session or a setup token", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    await http().post("/v1/auth/refresh").set({ Authorization: `Bearer ${challengeToken}` }).expect(401);
    const setup = await http().post("/v1/auth/password/setup").send({ setupToken: challengeToken, password: NEW_PASSWORD }).expect(401);
    expect(setup.body.code).toBe("SETUP_INVALID");
  });

  it("stale challenge after password reset: 401 CHALLENGE_INVALID", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    const code = lastCodeFor(BUYER);
    await prisma.user.update({ where: { phone: BUYER }, data: { tokenVersion: { increment: 1 } } });
    expect((await verifyCode(challengeToken, code).expect(401)).body.code).toBe("CHALLENGE_INVALID");
  });

  it("a garbage challenge token: 401 CHALLENGE_INVALID", async () => {
    expect((await verifyCode("not-a-token", "123456").expect(401)).body.code).toBe("CHALLENGE_INVALID");
  });

  it("switch turned off mid-step: verify still signs in", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    await setSwitches({ signInCode: false });
    await verifyCode(challengeToken, lastCodeFor(BUYER)).expect(200);
  });

  it("resend is throttled at 3 codes per 10 minutes", async () => {
    await setSwitches({ signInCode: true });
    const { challengeToken } = (await passwordLogin().expect(200)).body;
    // The password sent the first code; two more fit in the 3 per 10 minutes, and the third resend says none was sent.
    const answers = [];
    for (let i = 0; i < 3; i++) answers.push((await http().post("/v1/auth/password/login/resend").send({ challengeToken }).expect(200)).body);
    expect(answers.map((a) => a.sent)).toEqual([true, true, false]);
    expect(answers[2]).toEqual({ sent: false, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    expect(sent).toHaveLength(3);
  });

  it("resend with a bad token: 401 CHALLENGE_INVALID", async () => {
    const res = await http().post("/v1/auth/password/login/resend").send({ challengeToken: "nope" }).expect(401);
    expect(res.body.code).toBe("CHALLENGE_INVALID");
  });

  it("verified phone with an email: reset goes by SMS and keeps the email", async () => {
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "ali@example.com" } });
    expect((await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200)).body.channel).toBe("sms");
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } })).email).toBe("ali@example.com");
  });

  it("unverified phone with a linked email: reset goes by SMS and unlinks the email", async () => {
    // Someone signed up with a number that isn't theirs (sign-up code off) and linked their own email.
    await unverify();
    await prisma.user.update({ where: { phone: BUYER }, data: { email: "squatter@example.com" } });
    const requested = await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    expect(requested.body.channel).toBe("sms");
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    const owner = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
    expect(owner.phoneVerifiedAt).toBeInstanceOf(Date);
    expect(owner.email).toBeNull();
  });

  it("SMS reset marks the phone verified", async () => {
    await unverify();
    await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: lastCodeFor(BUYER), password: NEW_PASSWORD, app: "buyer" })
      .expect(200);
    expect(await verifiedAt()).toBeInstanceOf(Date);
  });

  it("setup code marks the phone verified; PASSWORD_NOT_SET comes before any code", async () => {
    const LEGACY = "+992925550777";
    await prisma.user.create({ data: { phone: LEGACY } });
    await setSwitches({ signInCode: true });
    expect((await passwordLogin(LEGACY).expect(409)).body.code).toBe("PASSWORD_NOT_SET");
    expect(sent).toEqual([]);

    await http().post("/v1/auth/otp/request").send({ phone: LEGACY, app: "buyer" }).expect(200);
    const { setupToken } = (await http().post("/v1/auth/otp/verify").send({ phone: LEGACY, code: lastCodeFor(LEGACY), app: "buyer" }).expect(200)).body;
    await http().post("/v1/auth/password/setup").send({ setupToken, password: PASSWORD }).expect(200);
    expect(await verifiedAt(LEGACY)).toBeInstanceOf(Date);
  });

  it("supplier app: app access is checked before any code is sent", async () => {
    await setSwitches({ signInCode: true });
    await passwordLogin(BUYER, PASSWORD, "supplier").expect(403);
    expect(sent).toEqual([]);
  });
});

describe("Telegram codes", () => {
  const CHAT = "555000111";
  const notSent = () => new MessageNotSent("NOT_SENT", "The message could not be sent.");
  const lastTelegramCode = () => lastTelegramCodeFor(CHAT);
  const resend = (challengeToken: string, channel?: "sms" | "telegram") =>
    http().post("/v1/auth/password/login/resend").send({ challengeToken, ...(channel && { channel }) });

  /** Connects the buyer's account to CHAT, as the bot does. */
  async function connectBuyer() {
    const user = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
    await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: CHAT, name: "Ali", language: "en" } });
    return user;
  }

  it("connected: a right password asks where to send, and sends nothing", async () => {
    await setSwitches({ signUpCode: false, signInCode: false });
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect(res.body).toEqual({ codeRequired: true, challengeToken: expect.any(String), expiresIn: 300, to: "+992*****0101", channel: null });
    expect(sent).toEqual([]);
    expect(sentTelegram).toEqual([]);
  });

  it("choosing Telegram sends the code there", async () => {
    const user = await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect((await resend(res.body.challengeToken, "telegram").expect(200)).body).toEqual({ sent: true, expiresIn: 300, to: "+992*****0101", channel: "telegram" });
    expect(sentTelegram).toEqual([
      { chatId: CHAT, message: expect.stringMatching(/^StroyBazaar code: \d{6}$/), meta: { purpose: "login_code", userId: user.id, confidential: true } },
    ]);
    expect(sent).toEqual([]);
  });

  it("choosing SMS sends an SMS", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect((await resend(res.body.challengeToken, "sms").expect(200)).body.channel).toBe("sms");
    expect(sent).toHaveLength(1);
    expect(sentTelegram).toEqual([]);
  });

  it("a Telegram pick after disconnecting goes by SMS", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    await prisma.telegramSignIn.deleteMany();
    expect((await resend(res.body.challengeToken, "telegram").expect(200)).body.channel).toBe("sms");
  });

  it("picking counts toward the 3-per-10-minutes limit", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    const answers = [];
    for (let i = 0; i < 4; i++) answers.push((await resend(res.body.challengeToken, "telegram").expect(200)).body);
    expect(sentTelegram).toHaveLength(3);
    expect(answers.map((a) => [a.sent, a.channel])).toEqual([
      [true, "telegram"],
      [true, "telegram"],
      [true, "telegram"],
      [false, "telegram"],
    ]);
  });

  it("a Telegram code signs in and leaves the phone unverified", async () => {
    await setSwitches({ signUpCode: false });
    await unverify();
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect(res.body.channel).toBeNull();
    expect((await resend(res.body.challengeToken, "telegram").expect(200)).body.channel).toBe("telegram");
    const signedIn = await verifyCode(res.body.challengeToken, lastTelegramCode()).expect(200);
    expect(signedIn.body).toMatchObject({ tokenType: "Bearer", user: { phone: BUYER } });
    expect(await verifiedAt()).toBeNull();
  });

  it("the sign-in that proves a phone goes by SMS even when connected", async () => {
    await unverify();
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect(res.body.channel).toBe("sms");
    expect(sentTelegram).toEqual([]);
    // A resend proves the phone too, so it goes by SMS as well.
    expect((await resend(res.body.challengeToken).expect(200)).body.channel).toBe("sms");
    expect(sentTelegram).toEqual([]);
    await verifyCode(res.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    expect(await verifiedAt()).toBeInstanceOf(Date);
    // Proven: from now on the person chooses where the code goes.
    expect((await passwordLogin().expect(200)).body.channel).toBeNull();
  });

  it("Telegram refuses: the code goes by SMS instead", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    expect(res.body).toMatchObject({ codeRequired: true, to: "+992*****0101", channel: null });
    failNextTelegram(notSent());
    expect((await resend(res.body.challengeToken, "telegram").expect(200)).body).toMatchObject({ to: "+992*****0101", channel: "sms" });
    expect(sentTelegram).toHaveLength(1);
    expect(sent).toHaveLength(1);
    // The refused Telegram code was taken back; the SMS one works.
    expect(await prisma.otpCode.count({ where: { channel: "telegram" } })).toBe(0);
    await verifyCode(res.body.challengeToken, lastCodeFor(BUYER)).expect(200);
    // The connection stays: the next sign-in offers Telegram again.
    expect((await passwordLogin().expect(200)).body.channel).toBeNull();
  });

  it("Telegram and SMS both failing: 503, no session", async () => {
    await connectBuyer();
    const failingSms = createApp({
      sms: {
        send: async () => {
          throw notSent();
        },
      },
      telegram: captureTelegram,
      telegramBotUsername: BOT_USERNAME,
      otpRateLimit: 1000,
      loginRateLimit: 1000,
    });
    const login = await request(failingSms).post("/v1/auth/password/login").send({ phone: BUYER, password: PASSWORD, app: "buyer" }).expect(200);
    expect(login.body.channel).toBeNull();
    failNextTelegram(notSent());
    const res = await request(failingSms)
      .post("/v1/auth/password/login/resend")
      .send({ challengeToken: login.body.challengeToken, channel: "telegram" })
      .expect(503);
    expect(res.body).toMatchObject({ code: "CODE_NOT_SENT" });
    expect(res.body.token).toBeUndefined();
    expect(await prisma.login.count()).toBe(0);
    expect(await prisma.otpCode.count()).toBe(0);
  });

  it("Send by SMS instead: an SMS code, and both codes work", async () => {
    await connectBuyer();
    const first = await passwordLogin().expect(200);
    await resend(first.body.challengeToken, "telegram").expect(200);
    const telegramCode = lastTelegramCode();
    const bySms = await resend(first.body.challengeToken, "sms").expect(200);
    expect(bySms.body).toEqual({ sent: true, expiresIn: 300, to: "+992*****0101", channel: "sms" });
    expect(sent).toHaveLength(1);
    await verifyCode(first.body.challengeToken, telegramCode).expect(200);

    const second = await passwordLogin().expect(200);
    await resend(second.body.challengeToken, "sms").expect(200);
    await verifyCode(second.body.challengeToken, lastCodeFor(BUYER)).expect(200);
  });

  it("a resend without a way sends to Telegram, as old app builds expect", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    const again = await resend(res.body.challengeToken).expect(200);
    expect(again.body).toEqual({ sent: true, expiresIn: 300, to: "+992*****0101", channel: "telegram" });
    expect(sentTelegram).toHaveLength(1);
    expect(sent).toEqual([]);
  });

  it("a wrong code counts against both live codes", async () => {
    await connectBuyer();
    const res = await passwordLogin().expect(200);
    await resend(res.body.challengeToken, "telegram").expect(200);
    await resend(res.body.challengeToken, "sms").expect(200);
    const live = [lastTelegramCode(), lastCodeFor(BUYER)];
    const wrong = ["000000", "111111", "222222"].find((code) => !live.includes(code))!;
    await verifyCode(res.body.challengeToken, wrong).expect(401);
    const codes = await prisma.otpCode.findMany({ select: { channel: true, attempts: true }, orderBy: { channel: "asc" } });
    expect(codes).toEqual([
      { channel: "sms", attempts: 1 },
      { channel: "telegram", attempts: 1 },
    ]);
  });

  it("after disconnecting, sign-in needs no code again", async () => {
    await connectBuyer();
    expect((await passwordLogin().expect(200)).body.codeRequired).toBe(true);
    await prisma.telegramSignIn.deleteMany();
    expect((await passwordLogin().expect(200)).body.token).toEqual(expect.any(String));
  });
});

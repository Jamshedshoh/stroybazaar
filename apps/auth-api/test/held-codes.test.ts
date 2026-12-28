// Codes Twilio Verify holds: message-api says the provider sent its own code, so auth-api keeps the row by
// message-api's message id instead of a hash, and asks message-api to check what the person types.
import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { CodeNotChecked } from "../src/message-api";
import { consumeCode } from "../src/otp";
import {
  checkedCodes,
  holdSmsCodes,
  http,
  lastTelegramCodeFor,
  resetDatabase,
  seedAccounts,
  sent,
  setHeldAnswer,
  setPassword,
  setSwitches,
  TEST_PASSWORD,
} from "./helpers";

const NEW = "+992935550303";
const BUYER = "+992925550101";
const CHAT = "555000111";
/** Any code: Twilio's answer (setHeldAnswer) decides, not our own code in the text. */
const TYPED = "123456";
const checkFailed = () => new CodeNotChecked("CHECK_FAILED", "The code could not be checked.");

/** Signs the buyer in with the password while the sign-in code is on: the challenge token of the code step. */
async function signInChallenge(): Promise<string> {
  await setSwitches({ signInCode: true });
  const res = await http().post("/v1/auth/password/login").send({ phone: BUYER, password: TEST_PASSWORD, app: "buyer" }).expect(200);
  expect(res.body.codeRequired).toBe(true);
  return res.body.challengeToken;
}
const verifySignIn = (challengeToken: string, code = TYPED) => http().post("/v1/auth/password/login/verify").send({ challengeToken, code });
const smsRow = (target = BUYER) => prisma.otpCode.findFirstOrThrow({ where: { target, channel: "sms" }, orderBy: { createdAt: "desc" } });

beforeEach(async () => {
  await resetDatabase();
  holdSmsCodes(true);
});

describe("sending codes Twilio holds", () => {
  it("a code Twilio holds is stored by its message id, not a hash", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    expect(await prisma.otpCode.findFirstOrThrow({ where: { target: NEW } })).toMatchObject({
      channel: "sms",
      purpose: "signup",
      codeHash: null,
      messageId: "held-1",
      consumedAt: null,
    });
  });

  it("a held code still counts toward 3 per 10 minutes", async () => {
    for (let i = 0; i < 4; i++) await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    expect(sent).toHaveLength(3);
    expect(await prisma.otpCode.count({ where: { target: NEW } })).toBe(3);
  });
});

describe("checking codes Twilio holds", () => {
  beforeEach(async () => {
    await seedAccounts();
    await setPassword(BUYER, TEST_PASSWORD);
  });

  it("the code Twilio holds finishes a sign-up", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: TYPED, password: TEST_PASSWORD }).expect(200);
    expect(checkedCodes).toEqual([{ id: "held-1", code: TYPED }]);
  });

  it("the code Twilio holds sets a first password", async () => {
    await prisma.user.update({ where: { phone: BUYER }, data: { passwordHash: null } });
    await http().post("/v1/auth/otp/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    const res = await http().post("/v1/auth/otp/verify").send({ phone: BUYER, code: TYPED, app: "buyer" }).expect(200);
    expect(res.body.setupToken).toEqual(expect.any(String));
    expect(checkedCodes).toEqual([{ id: "held-1", code: TYPED }]);
  });

  it("the code Twilio holds finishes a sign-in", async () => {
    const res = await verifySignIn(await signInChallenge()).expect(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(checkedCodes).toEqual([{ id: "held-1", code: TYPED }]);
  });

  it("the code Twilio holds resets a password", async () => {
    await http().post("/v1/auth/password/reset/request").send({ phone: BUYER, app: "buyer" }).expect(200);
    const done = await http()
      .post("/v1/auth/password/reset/confirm")
      .send({ phone: BUYER, code: TYPED, password: "Another-pass-456", app: "buyer" })
      .expect(200);
    expect(done.body.user.phone).toBe(BUYER);
    expect(checkedCodes).toEqual([{ id: "held-1", code: TYPED }]);
  });

  it("a wrong held code is 401 OTP_INVALID and counts a try", async () => {
    const token = await signInChallenge();
    setHeldAnswer(false);
    expect((await verifySignIn(token).expect(401)).body.code).toBe("OTP_INVALID");
    expect((await smsRow()).attempts).toBe(1);
  });

  it("a held code that can't be checked is 503 CODE_NOT_CHECKED and counts nothing", async () => {
    const token = await signInChallenge();
    setHeldAnswer(checkFailed());
    const res = await verifySignIn(token).expect(503);
    expect(res.body).toEqual({ code: "CODE_NOT_CHECKED", message: "We couldn't check the code. Try again in a minute." });
    expect(await smsRow()).toMatchObject({ attempts: 0, consumedAt: null });
    // Once message-api answers again, the same code works.
    setHeldAnswer(true);
    await verifySignIn(token).expect(200);
  });

  it("after 5 wrong tries a held code is locked without asking Twilio", async () => {
    const token = await signInChallenge();
    setHeldAnswer(false);
    for (let i = 0; i < 5; i++) await verifySignIn(token).expect(401);
    setHeldAnswer(true);
    await verifySignIn(token).expect(401);
    expect(checkedCodes).toHaveLength(5);
  });

  it("an expired held code is refused without asking Twilio", async () => {
    const token = await signInChallenge();
    await prisma.otpCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await verifySignIn(token).expect(401);
    expect(checkedCodes).toEqual([]);
  });

  it("a held code works once, even if Twilio would approve it again", async () => {
    await http().post("/v1/auth/signup/request").send({ phone: NEW }).expect(200);
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: TYPED, password: TEST_PASSWORD }).expect(200);
    await prisma.user.delete({ where: { phone: NEW } });
    await http().post("/v1/auth/signup/confirm").send({ phone: NEW, code: TYPED, password: TEST_PASSWORD }).expect(401);
    expect(checkedCodes).toHaveLength(1);
  });

  it("a sender without check can't check a held code: 503", async () => {
    await prisma.otpCode.create({
      data: { target: NEW, channel: "sms", purpose: "signup", codeHash: null, messageId: "m1", expiresAt: new Date(Date.now() + 60_000) },
    });
    await expect(consumeCode({ target: NEW, channel: "sms", purpose: "signup" }, TYPED, {})).rejects.toMatchObject({ status: 503, code: "CODE_NOT_CHECKED" });
    expect((await smsRow(NEW)).attempts).toBe(0);
  });

  describe("sign-in with Telegram and a held SMS code", () => {
    /** Telegram connected: the code goes to Telegram first, then "Send by SMS instead" sends one Twilio holds. */
    async function bothCodes(): Promise<{ token: string; telegramCode: string }> {
      const user = await prisma.user.findUniqueOrThrow({ where: { phone: BUYER } });
      await prisma.telegramSignIn.create({ data: { userId: user.id, chatId: CHAT, name: "Ali", language: "en" } });
      const res = await http().post("/v1/auth/password/login").send({ phone: BUYER, password: TEST_PASSWORD, app: "buyer" }).expect(200);
      const token = res.body.challengeToken;
      await http().post("/v1/auth/password/login/resend").send({ challengeToken: token, channel: "telegram" }).expect(200);
      await http().post("/v1/auth/password/login/resend").send({ challengeToken: token, channel: "sms" }).expect(200);
      expect(await prisma.otpCode.count({ where: { consumedAt: null } })).toBe(2);
      return { token, telegramCode: lastTelegramCodeFor(CHAT) };
    }
    const attempts = async () =>
      Object.fromEntries((await prisma.otpCode.findMany({ select: { channel: true, attempts: true } })).map((r) => [r.channel, r.attempts]));
    /** A code that is neither the Telegram code nor anything Twilio approves. */
    const wrongFor = (telegramCode: string) => (telegramCode === "000000" ? "000001" : "000000");

    it("the Telegram code works without asking Twilio", async () => {
      const { token, telegramCode } = await bothCodes();
      await verifySignIn(token, telegramCode).expect(200);
      expect(checkedCodes).toEqual([]);
    });

    it("the held SMS code works too", async () => {
      const { token, telegramCode } = await bothCodes();
      await verifySignIn(token, wrongFor(telegramCode)).expect(200);
      expect(checkedCodes).toHaveLength(1);
    });

    it("a wrong guess counts on both", async () => {
      const { token, telegramCode } = await bothCodes();
      setHeldAnswer(false);
      await verifySignIn(token, wrongFor(telegramCode)).expect(401);
      expect(await attempts()).toEqual({ telegram: 1, sms: 1 });
    });

    it("a failed check counts a try on the Telegram code only", async () => {
      const { token, telegramCode } = await bothCodes();
      setHeldAnswer(checkFailed());
      await verifySignIn(token, wrongFor(telegramCode)).expect(503);
      expect(await attempts()).toEqual({ telegram: 1, sms: 0 });
    });
  });
});

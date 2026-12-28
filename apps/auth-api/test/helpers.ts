import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { createApp } from "../src/app";
import { hashPassword } from "../src/password";
import type { CodeMeta, SmsSender } from "../src/sms";
import type { TelegramMeta, TelegramSender } from "../src/telegram";

export const sent: { phone: string; message: string; meta: CodeMeta }[] = [];
/** While on, every SMS code is one Twilio Verify holds: send answers its message id (held-1, held-2, …). */
let holding = false;
export const holdSmsCodes = (on: boolean) => {
  holding = on;
};
/** Held codes auth-api asked message-api to check, and what those checks answer (an Error is thrown). */
export const checkedCodes: { id: string; code: string }[] = [];
let heldAnswer: boolean | Error = true;
export const setHeldAnswer = (answer: boolean | Error) => {
  heldAnswer = answer;
};
export const captureSms: SmsSender = {
  async send(phone, message, meta) {
    sent.push({ phone, message, meta });
    return holding ? { providerCodeId: `held-${sent.length}` } : undefined;
  },
  async check(id, code) {
    checkedCodes.push({ id, code });
    if (heldAnswer instanceof Error) throw heldAnswer;
    return heldAnswer;
  },
};

/** Telegram messages auth-api asked message-api for, failed ones included. */
export const sentTelegram: { chatId: string; message: string; meta: TelegramMeta }[] = [];
let telegramFailures: Error[] = [];
/** The next Telegram send records the message, then throws `error`. */
export const failNextTelegram = (error: Error) => {
  telegramFailures.push(error);
};
export const captureTelegram: TelegramSender = {
  async send(chatId, message, meta) {
    sentTelegram.push({ chatId, message, meta });
    const error = telegramFailures.shift();
    if (error) throw error;
  },
};

/** The bot's username in these tests: Telegram sign-in is available. */
export const BOT_USERNAME = "sb_test_bot";

export const app = createApp({ sms: captureSms, telegram: captureTelegram, telegramBotUsername: BOT_USERNAME, otpRateLimit: 1000, loginRateLimit: 1000 });
export const http = () => request(app);

export async function resetDatabase() {
  sent.length = 0;
  holding = false;
  checkedCodes.length = 0;
  heldAnswer = true;
  sentTelegram.length = 0;
  telegramFailures = [];
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

/** A supplier with a staff account, a moderator, and a buyer. */
export async function seedAccounts() {
  const supplier = await prisma.supplier.create({
    data: { name: "Cement Yard", status: "verified", location: t("Khujand"), phones: ["+992 1"], languages: ["ru"] },
  });
  await prisma.user.create({ data: { phone: "+992900000001", phoneVerifiedAt: new Date(), memberships: { create: { supplierId: supplier.id } } } });
  await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  return { supplier };
}

export type LoginApp = "buyer" | "supplier" | "admin";

/** The password `login` gives accounts that sign in for the first time. */
export const TEST_PASSWORD = "Strong-pass-123";

/** Requests an SMS code and verifies it for `app`, returning the raw response (a setup token). */
export async function verify(phone: string, app: LoginApp = "buyer") {
  await http().post("/v1/auth/otp/request").send({ phone, app }).expect(200);
  return http().post("/v1/auth/otp/verify").send({ phone, code: lastCodeFor(phone), app });
}

/**
 * Signs in to `app`: an account without a password sets `TEST_PASSWORD` first (code, then setup),
 * one with a password signs in with it.
 */
export async function login(phone: string, app: LoginApp = "buyer") {
  const account = await prisma.user.findUnique({ where: { phone }, select: { passwordHash: true } });
  let res;
  if (account?.passwordHash) {
    res = await http().post("/v1/auth/password/login").send({ phone, password: TEST_PASSWORD, app });
  } else {
    const verified = await verify(phone, app);
    if (verified.status !== 200) throw new Error(`Verify failed: ${verified.status} ${JSON.stringify(verified.body)}`);
    res = await http().post("/v1/auth/password/setup").send({ setupToken: verified.body.setupToken, password: TEST_PASSWORD });
  }
  if (res.status !== 200) throw new Error(`Login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body as { token: string; user: { id: string } };
}

export function lastCodeFor(phone: string) {
  const message = sent.filter((m) => m.phone === phone).at(-1)?.message;
  const code = message?.match(/\d{6}/)?.[0];
  if (!code) throw new Error(`No OTP sent to ${phone}`);
  return code;
}

/** The code in the newest Telegram message to `chatId`. */
export function lastTelegramCodeFor(chatId: string) {
  const code = sentTelegram.filter((m) => m.chatId === chatId).at(-1)?.message.match(/\d{6}/)?.[0];
  if (!code) throw new Error(`No code sent to Telegram chat ${chatId}`);
  return code;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Gives the account with this phone a password, as if it had set one. */
export async function setPassword(phone: string, password: string) {
  await prisma.user.update({ where: { phone }, data: { passwordHash: await hashPassword(password) } });
}

/** Sets the admin sign-in switches and countries (row id 1); anything left out keeps its default. */
export async function setSwitches(values: Partial<{ signUpCode: boolean; signInCode: boolean; countries: string[] }>) {
  await prisma.authSettings.upsert({ where: { id: 1 }, update: values, create: { id: 1, ...values } });
}

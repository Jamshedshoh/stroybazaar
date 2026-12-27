import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { createApp } from "../src/app";
import { hashPassword } from "../src/password";
import type { EmailSender } from "../src/email";
import type { CodeMeta, SmsSender } from "../src/sms";

export const sent: { phone: string; message: string; meta: CodeMeta }[] = [];
export const captureSms: SmsSender = {
  async send(phone, message, meta) {
    sent.push({ phone, message, meta });
  },
};

export const emailed: { to: string; subject: string; text: string; meta: CodeMeta }[] = [];
export const captureEmail: EmailSender = {
  async send(to, subject, text, meta) {
    emailed.push({ to, subject, text, meta });
  },
};

export const app = createApp({ sms: captureSms, email: captureEmail, otpRateLimit: 1000, loginRateLimit: 1000 });
export const http = () => request(app);

export async function resetDatabase() {
  sent.length = 0;
  emailed.length = 0;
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

/** The code in the newest email to `to`. */
export function lastEmailCodeFor(to: string) {
  const code = emailed.filter((m) => m.to === to).at(-1)?.text.match(/\b\d{6}\b/)?.[0];
  if (!code) throw new Error(`No code emailed to ${to}`);
  return code;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Gives the account with this phone a password, as if it had set one. */
export async function setPassword(phone: string, password: string) {
  await prisma.user.update({ where: { phone }, data: { passwordHash: await hashPassword(password) } });
}

/** Sets the admin sign-in switches (row id 1); anything left out keeps its default. */
export async function setSwitches(values: Partial<{ signUpCode: boolean; signInCode: boolean }>) {
  await prisma.authSettings.upsert({ where: { id: 1 }, update: values, create: { id: 1, ...values } });
}

import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { createApp } from "../src/app";
import type { CodeVerifier, EmailProvider, Providers, PushProvider, SmsProvider, TelegramProvider } from "../src/providers/types";

type SmsSend = Parameters<SmsProvider["send"]>[0];
type EmailSend = Parameters<EmailProvider["send"]>[0];
type PushSend = Parameters<PushProvider["send"]>[0];
type TelegramSend = Parameters<TelegramProvider["send"]>[0];

/** A provider whose next send can be made to fail once (`nextError`) or every time (`failAlways`), recording every attempt. */
type Fake<P> = P & { nextError: Error | null; failAlways: Error | null };

const takeError = (fake: { nextError: Error | null; failAlways: Error | null }) => {
  if (fake.failAlways) throw fake.failAlways;
  const error = fake.nextError;
  fake.nextError = null;
  if (error) throw error;
};

export const smsSent: SmsSend[] = [];
export const fakeSms: Fake<SmsProvider> = {
  name: "fake",
  nextError: null,
  failAlways: null,
  serves: (phone) => phone.startsWith("+992"),
  async send(m) {
    smsSent.push(m);
    takeError(fakeSms);
    return { providerMessageId: `sms-${smsSent.length}`, parts: 1 };
  },
};

export const emailSent: EmailSend[] = [];
export const fakeEmail: Fake<EmailProvider> = {
  name: "fake",
  nextError: null,
  failAlways: null,
  async send(m) {
    emailSent.push(m);
    takeError(fakeEmail);
    return { providerMessageId: `email-${emailSent.length}`, parts: 1 };
  },
};

export const pushSent: PushSend[] = [];
/** Pushes to a phone run at once, so failing one phone goes by its push address (`failFor`), not by send order. */
export const fakePush: Fake<PushProvider> & { failFor: Map<string, Error> } = {
  name: "fake",
  nextError: null,
  failAlways: null,
  failFor: new Map(),
  async send(m) {
    pushSent.push(m);
    const error = fakePush.failFor.get(m.pushToken);
    if (error) throw error;
    takeError(fakePush);
    return { providerMessageId: `push-${pushSent.length}`, parts: 1 };
  },
};

export const telegramSent: TelegramSend[] = [];
export const fakeTelegram: Fake<TelegramProvider> = {
  name: "telegram",
  nextError: null,
  failAlways: null,
  async send(m) {
    telegramSent.push(m);
    takeError(fakeTelegram);
    return { providerMessageId: `tg-${telegramSent.length}`, parts: 1 };
  },
};

export const providers: Providers = { sms: fakeSms, email: fakeEmail, push: fakePush, telegram: fakeTelegram };

/** Phones Twilio Verify was asked to send a code to, and the codes it was asked to check. */
export const verifyStarted: string[] = [];
export const verifyChecks: { phone: string; code: string }[] = [];
/** Twilio Verify: a start fails once with `nextError` or every time with `failAlways`; a check answers `answer` (an Error is thrown). */
export const fakeVerify: CodeVerifier & { nextError: Error | null; failAlways: Error | null; answer: boolean | Error } = {
  nextError: null,
  failAlways: null,
  answer: true,
  async start(phone) {
    verifyStarted.push(phone);
    takeError(fakeVerify);
    return { providerMessageId: `VE${verifyStarted.length}`, parts: 1 };
  },
  async check(phone, code) {
    verifyChecks.push({ phone, code });
    if (fakeVerify.answer instanceof Error) throw fakeVerify.answer;
    return fakeVerify.answer;
  },
};
/** Twilio with a Verify service: reaches every number; ordinary SMS go to smsSent. */
export const fakeTwilio: SmsProvider = {
  name: "twilio",
  serves: () => true,
  async send(m) {
    smsSent.push(m);
    return { providerMessageId: `SM${smsSent.length}`, parts: 1 };
  },
  verify: fakeVerify,
};

/** auth-api's key in these tests. */
export const KEY = { "X-Service-Key": "k-auth" };

export const app = createApp({ providers, serviceKeys: new Map([["k-auth", "auth-api"]]) });
export const http = () => request(app);

/** message-api whose SMS provider is Twilio with Verify. */
export const verifyApp = createApp({ providers: { ...providers, sms: fakeTwilio }, serviceKeys: new Map([["k-auth", "auth-api"]]) });
export const verifyHttp = () => request(verifyApp);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function resetDatabase() {
  smsSent.length = 0;
  emailSent.length = 0;
  pushSent.length = 0;
  telegramSent.length = 0;
  fakeSms.nextError = fakeEmail.nextError = fakePush.nextError = fakeTelegram.nextError = null;
  fakeSms.failAlways = fakeEmail.failAlways = fakePush.failAlways = fakeTelegram.failAlways = null;
  fakePush.failFor.clear();
  verifyStarted.length = 0;
  verifyChecks.length = 0;
  fakeVerify.nextError = fakeVerify.failAlways = null;
  fakeVerify.answer = true;
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

/** A valid Telegram request: a sign-in code to a chat. */
export const telegram = (overrides: Record<string, unknown> = {}) => ({
  channel: "telegram",
  to: { chatId: "987654321" },
  purpose: "login_code",
  text: "StroyBazaar code: 123456",
  confidential: true,
  ...overrides,
});

/** A valid SMS request to a Tajik number. */
export const sms = (overrides: Record<string, unknown> = {}) => ({
  channel: "sms",
  to: { phone: "+992925550101" },
  purpose: "signup_code",
  text: "StroyBazaar code: 123456",
  confidential: true,
  ...overrides,
});

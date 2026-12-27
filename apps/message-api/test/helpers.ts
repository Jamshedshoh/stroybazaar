import { prisma } from "@stroybazaar/db";
import request from "supertest";
import { createApp } from "../src/app";
import type { EmailProvider, Providers, PushProvider, SmsProvider } from "../src/providers/types";

type SmsSend = Parameters<SmsProvider["send"]>[0];
type EmailSend = Parameters<EmailProvider["send"]>[0];
type PushSend = Parameters<PushProvider["send"]>[0];

/** A provider whose next send can be made to fail once (`nextError`), recording every attempt. */
type Fake<P> = P & { nextError: Error | null };

const takeError = (fake: { nextError: Error | null }) => {
  const error = fake.nextError;
  fake.nextError = null;
  if (error) throw error;
};

export const smsSent: SmsSend[] = [];
export const fakeSms: Fake<SmsProvider> = {
  name: "fake",
  nextError: null,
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
  async send(m) {
    emailSent.push(m);
    takeError(fakeEmail);
    return { providerMessageId: `email-${emailSent.length}`, parts: 1 };
  },
};

export const pushSent: PushSend[] = [];
export const fakePush: Fake<PushProvider> = {
  name: "fake",
  nextError: null,
  async send(m) {
    pushSent.push(m);
    takeError(fakePush);
    return { providerMessageId: `push-${pushSent.length}`, parts: 1 };
  },
};

export const providers: Providers = { sms: fakeSms, email: fakeEmail, push: fakePush };

/** auth-api's key in these tests. */
export const KEY = { "X-Service-Key": "k-auth" };

export const app = createApp({ providers, serviceKeys: new Map([["k-auth", "auth-api"]]) });
export const http = () => request(app);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function resetDatabase() {
  smsSent.length = 0;
  emailSent.length = 0;
  pushSent.length = 0;
  fakeSms.nextError = fakeEmail.nextError = fakePush.nextError = null;
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

/** A valid SMS request to a Tajik number. */
export const sms = (overrides: Record<string, unknown> = {}) => ({
  channel: "sms",
  to: { phone: "+992925550101" },
  purpose: "signup_code",
  text: "StroyBazaar code: 123456",
  confidential: true,
  ...overrides,
});

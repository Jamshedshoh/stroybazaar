import { prisma, type Supplier } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { createApp } from "../src/app";
import type { PushSender, TelegramSender } from "../src/delivery";

type PushInput = Parameters<PushSender["send"]>[0];

/** Every Telegram reply sent, as [chatId, text]; `failNext` makes the next send throw. */
export const telegramSent: [string, string][] = [];
export const fakeTelegram: TelegramSender & { failNext: Error | null } = {
  failNext: null,
  async send(chatId, text) {
    const error = fakeTelegram.failNext;
    fakeTelegram.failNext = null;
    if (error) throw error;
    telegramSent.push([chatId, text]);
  },
};

export const pushSent: PushInput[] = [];
export const fakePush: PushSender & { failNext: Error | null } = {
  failNext: null,
  async send(input) {
    const error = fakePush.failNext;
    fakePush.failNext = null;
    if (error) throw error;
    pushSent.push(input);
  },
};

export const app = createApp({ publicUrl: "http://localhost:4006", telegram: fakeTelegram, push: fakePush });
export const http = () => request(app);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function resetDatabase() {
  telegramSent.length = 0;
  pushSent.length = 0;
  fakeTelegram.failNext = fakePush.failNext = null;
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(
    `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

const text = (s: string) => ({ en: s, ru: s, tj: s });

/** An account and its sign-in token. */
export async function person(phone: string, data: { name?: string; role?: "buyer" | "admin"; language?: "en" | "ru" | "tj" } = {}) {
  const user = await prisma.user.create({ data: { phone, ...data } });
  const { token } = await signAccessToken(user.id, user.tokenVersion);
  return { user, token, auth: bearer(token) };
}

export function supplier(name: string): Promise<Supplier> {
  return prisma.supplier.create({ data: { name, status: "verified", location: text("Khujand"), phones: [], languages: ["ru"] } });
}

/** A staff member of the given suppliers, with their token. */
export async function staff(phone: string, suppliers: Supplier[]) {
  const member = await person(phone);
  for (const s of suppliers) await prisma.staffMembership.create({ data: { userId: member.user.id, supplierId: s.id } });
  return member;
}

export function order(buyerId: string, supplierId: string) {
  return prisma.order.create({
    data: { buyerId, supplierId, total: 150, paymentMethod: "cod", city: "khujand", deliveryAddress: "Somoni 1" },
  });
}

import { prisma, type Supplier } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { createApp } from "../src/app";

export const app = createApp({ publicUrl: "http://localhost:4006" });
export const http = () => request(app);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function resetDatabase() {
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

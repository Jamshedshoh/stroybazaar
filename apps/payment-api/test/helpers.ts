import { prisma, type City, type Prisma } from "@stroybazaar/db";
import { bookingEndsOn, dateOf, signAccessToken } from "@stroybazaar/server";
import { addDays, tajikToday } from "@stroybazaar/shared";
import request from "supertest";
import { AlifRefused, AlifUnreachable, type AlifStatus, type Gateway, type OpenInput } from "../src/alif";
import { createApp } from "../src/app";

/** Alif as the tests want it: what it was asked, and what it says. A signed callback is one with `signed: true`. */
export const alif = {
  opened: [] as OpenInput[],
  cancelled: [] as { transactionId: string; amount: string }[],
  says: new Map<string, AlifStatus | null>(),
  asked: 0,
  down: false,
  refuses: false,
  reset() {
    Object.assign(this, { opened: [], cancelled: [], says: new Map(), asked: 0, down: false, refuses: false });
  },
};
const answer = () => {
  if (alif.down) throw new AlifUnreachable("down");
  if (alif.refuses) throw new AlifRefused("no");
};
export const gateway: Gateway = {
  async open(input) {
    answer();
    alif.opened.push(input);
    return { url: `https://alif.test/${input.orderNo}` };
  },
  async status(orderNo) {
    alif.asked++;
    if (alif.down) throw new AlifUnreachable("down");
    return alif.says.get(orderNo) ?? null;
  },
  async cancel(input) {
    alif.cancelled.push(input);
    answer();
  },
  readCallback: (body) => {
    const { signed, ...about } = body as { signed?: boolean; orderNo?: string; transactionId?: string };
    return signed ? about : null;
  },
};
export const ok = (amount: string | null = "200.00", transactionId = "77"): AlifStatus => ({ status: "ok", transactionId, amount });

export const app = createApp({ publicUrl: "http://pay.test", supplierAppUrl: "http://shop.test", gateway });
export const http = () => request(app);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });
export const DAY = 24 * 60 * 60 * 1000;
export const inDays = (days: number) => new Date(Date.now() + days * DAY);

export async function resetDatabase() {
  alif.reset();
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
}

let phone = 0;
export async function person(data: { role?: "admin"; name?: string } = {}) {
  const user = await prisma.user.create({ data: { phone: `+9929${String(++phone).padStart(8, "0")}`, name: data.name ?? null, role: data.role ?? "buyer" } });
  return { id: user.id, phone: user.phone, token: (await signAccessToken(user.id)).token };
}

/** A verified supplier with one staff member. */
export async function supplier(name = "Yard", cities: City[] = ["dushanbe"]) {
  const row = await prisma.supplier.create({ data: { name, status: "verified", location: t("Korvon"), phones: ["+992 372 1"], languages: ["ru"], cities } });
  const staff = await person();
  await prisma.staffMembership.create({ data: { userId: staff.id, supplierId: row.id } });
  return { id: row.id, staff };
}

export const spot = (places = 1) => prisma.spot.create({ data: { placement: "homeCarousel", places, priceDay: 50, priceWeek: 300, priceMonth: 1000 } });

/** A booking of three days from tomorrow, holding its places unless it ran out. */
export async function booking(spotId: string, supplierId: string, data: Partial<Prisma.BookingUncheckedCreateInput> = {}) {
  const from = addDays(tajikToday(), 1);
  const status = data.status ?? "waiting";
  const holds = status === "waiting" || status === "booked";
  return prisma.booking.create({
    data: {
      spotId, supplierId, startsOn: dateOf(from), endsOn: dateOf(bookingEndsOn(from, "day", 3)), unit: "day", count: 3, price: 150, createdById: "someone",
      payBy: new Date(Date.now() + 30 * 60_000), ...data, status,
      cities: { create: [{ city: "dushanbe" }] },
      ...(holds && { places: { createMany: { data: [0, 1, 2].map((i) => ({ spotId, city: "dushanbe" as const, day: dateOf(addDays(from, i)), supplierId })) } } }),
    },
  });
}

/** Premium on, at 200 somoni for the assistant. */
export async function premiumOn(more: Prisma.PaymentSettingsUncheckedCreateInput = {}) {
  await prisma.paymentSettings.upsert({ where: { id: 1 }, create: { id: 1, premiumOn: true, ...more }, update: { premiumOn: true, ...more } });
  await prisma.premiumPrice.upsert({ where: { feature: "assistant" }, create: { feature: "assistant", price: 200 }, update: { price: 200 } });
}

let order = 0;
export const payment = (supplierId: string, data: Partial<Prisma.PaymentUncheckedCreateInput> = {}) =>
  prisma.payment.create({
    data: { orderNo: `T-${++order}-${Date.now()}`, kind: "pass", feature: "assistant", supplierId, userId: "someone", groupId: `g${order}`, amount: 200, method: "korti_milli", ...data },
  });

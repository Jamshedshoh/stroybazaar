import { prisma, type City, type DeliveryWay, type DriverStatus, type OrderStatus, type PaymentMethod, type Prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import { addDays, tajikToday } from "@stroybazaar/shared";
import request from "supertest";
import { createApp } from "../src/app";
import type { PushInput, SmsInput } from "../src/notices";

export const sentSms: SmsInput[] = [];
export const sentPushes: PushInput[] = [];
let smsFailure: Error | null = null;
/** Makes every SMS fail with `error`, as message-api does without a provider; null: they go out again. */
export const failSms = (error: Error | null) => {
  smsFailure = error;
};
export const app = createApp({
  sms: {
    async send(input) {
      sentSms.push(input);
      if (smsFailure) throw smsFailure;
    },
  },
  push: {
    async send(input) {
      sentPushes.push(input);
    },
  },
});
export const http = () => request(app);
export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
export const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

export const HOUR = 60 * 60 * 1000;
export const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export async function resetDatabase() {
  sentSms.length = 0;
  sentPushes.length = 0;
  smsFailure = null;
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
}

let phone = 0;
/** An account with its token; `role: "admin"` for a moderator. */
export async function person(data: { role?: "admin"; name?: string; phone?: string; proved?: boolean } = {}) {
  const user = await prisma.user.create({ data: { phone: data.phone ?? `+9929${String(++phone).padStart(8, "0")}`, phoneVerifiedAt: data.proved === false ? null : new Date(), name: data.name ?? null, language: "en", role: data.role ?? "buyer" } });
  return { id: user.id, phone: user.phone, token: (await signAccessToken(user.id)).token };
}

/** A verified supplier with one staff member. */
export async function supplier(name = "Yard", cities: City[] = ["dushanbe"]) {
  const row = await prisma.supplier.create({ data: { name, status: "verified", location: t("Korvon"), phones: ["+992 372 1"], languages: ["ru"], cities } });
  const staff = await person();
  await prisma.staffMembership.create({ data: { userId: staff.id, supplierId: row.id } });
  return { id: row.id, staff };
}

export async function size(name: string, maxKg: number, prices: Partial<Record<City, number>> = {}) {
  return prisma.vehicleSize.create({
    data: { name: t(name), maxKg, position: maxKg, prices: { create: Object.entries(prices).map(([city, amount]) => ({ city: city as City, amount })) } },
  });
}

/** An account that is a driver, approved and with a tested vehicle unless said otherwise. */
export async function driver(sizeId: string, data: { name?: string; status?: DriverStatus; capacityKg?: number; cities?: City[]; vehicle?: Partial<Prisma.DriverUncheckedCreateInput> } = {}) {
  const who = await person();
  const photo = await prisma.driverPhoto.create({ data: { userId: who.id, mime: "image/png", bytes: new Uint8Array(PNG) } });
  const row = await prisma.driver.create({
    data: {
      userId: who.id, status: data.status ?? "approved", name: data.name ?? "Driver", sizeId, capacityKg: data.capacityKg ?? 1500, plate: "1234AB01",
      cities: data.cities ?? ["dushanbe"], licencePhotoId: photo.id, vehiclePhotoId: photo.id,
      backPhotoId: photo.id, sidePhotoId: photo.id, cargoPhotoId: photo.id, certificatePhotoId: photo.id,
      vehicleStatus: "passed", vehicleTestedAt: new Date(), vehicleValidUntil: new Date(addDays(tajikToday(), 90)), ...data.vehicle,
    },
  });
  return { ...who, driverId: row.id, photoId: photo.id };
}

export async function order(supplierId: string, buyerId: string, data: { city?: City; paymentMethod?: PaymentMethod; status?: OrderStatus; way?: DeliveryWay } = {}) {
  return prisma.order.create({
    data: {
      supplierId, buyerId, total: 3900, paymentMethod: data.paymentMethod ?? "bank_transfer", status: data.status ?? "confirmed", city: data.city ?? "dushanbe",
      way: data.way ?? "supplier", deliveryAddress: data.way === "pickup" ? "" : "12 Lenin Street, flat 7", pickupAddress: data.way === "pickup" ? "Korvon market, gate 3" : null,
      lines: {
        create: {
          quantity: 50, unitPrice: 78, regularUnitPrice: 78,
          product: { create: { supplierId, name: t("Cement M400"), attributes: t("50 kg"), price: 78, legacyUnit: t("bag") } },
        },
      },
    },
  });
}

/** The methods of one signed-in person. */
export const as = (token: string) => ({
  get: (path: string) => http().get(`/v1${path}`).set(bearer(token)),
  patch: (path: string, body: object) => http().patch(`/v1${path}`).set(bearer(token)).send(body),
  put: (path: string, body: object) => http().put(`/v1${path}`).set(bearer(token)).send(body),
  post: (path: string, body: object = {}) => http().post(`/v1${path}`).set(bearer(token)).send(body),
  del: (path: string) => http().delete(`/v1${path}`).set(bearer(token)),
});
export const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });
export const eventsOf = async (orderId: string) => (await prisma.orderEvent.findMany({ where: { orderId }, orderBy: { createdAt: "asc" } })).map((e) => e.kind);

/** Two drivers of the old load board, a supplier, a buyer and two vehicle sizes priced in Dushanbe. */
export async function market() {
  await resetDatabase();
  const admin = await person({ role: "admin" });
  const small = await size("Small truck", 1500, { dushanbe: 150 });
  const large = await size("Large truck", 5000, { dushanbe: 400 });
  const yard = await supplier();
  const buyer = await person({ name: "Buyer Name" });
  return { admin, small, large, yard, buyer, a: await driver(small.id, { name: "Driver A" }), b: await driver(small.id, { name: "Driver B" }) };
}
export type Market = Awaited<ReturnType<typeof market>>;

/** A load Driver A was chosen for before the board closed. */
export async function assigned(m: Market, { by = "supplier", ...more }: { by?: "supplier" | "buyer"; paymentMethod?: PaymentMethod } = {}) {
  const { id: orderId } = await order(m.yard.id, m.buyer.id, { way: by === "buyer" ? "buyer_driver" : "supplier", ...more });
  const load = await prisma.load.create({
    data: {
      orderId, activeOrderId: orderId, supplierId: m.yard.id, city: "dushanbe", sizeId: m.small.id, arrangedBy: by, price: 150, weightKg: 1000, pickupAddress: "Korvon market, gate 3", pickupArea: "Korvon",
      dropoffArea: "Centre", readyAt: new Date(), note: "Ring at the gate", status: "assigned", driverId: m.a.driverId, arriveAt: new Date(Date.now() + HOUR), assignedAt: new Date(),
      events: { create: [{ kind: "posted", createdAt: new Date(Date.now() - HOUR) }, { kind: "chosen", driverId: m.a.driverId }] },
      requests: { create: { driverId: m.a.driverId, arriveAt: new Date(), status: "chosen" } },
    },
  });
  return { orderId, loadId: load.id };
}
export const step = (loadId: string, token: string, name: "cancel" | "picked-up" | "delivered") => http().post(`/v1/my-loads/${loadId}/${name}`).set(bearer(token));

export const PLACE = { city: "dushanbe", address: "Korvon market, gate 3", note: "9 to 18" };
export const setPrice = (orderId: string, price: number, token: string) => as(token).put(`/supplier/orders/${orderId}/delivery-price`, { price });
export const answerPrice = (orderId: string, how: "accept" | "decline", body: object, token: string) => as(token).post(`/buyer/orders/${orderId}/delivery-price/${how}`, body);

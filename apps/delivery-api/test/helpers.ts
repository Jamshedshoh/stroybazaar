import { prisma, type City, type DeliveryWay, type DriverStatus, type PaymentMethod, type Prisma } from "@stroybazaar/db";
import { saveFeatureFlags, signAccessToken } from "@stroybazaar/server";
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

export async function order(supplierId: string, buyerId: string, data: { city?: City; paymentMethod?: PaymentMethod; status?: "placed" | "confirmed"; way?: DeliveryWay } = {}) {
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

export const deliveryOn = async (adminId: string) => {
  await saveFeatureFlags([{ key: "delivery", mode: "all", supplierIds: [] }], adminId);
};

export const loadBody = (sizeId: string, more: object = {}) => ({
  sizeId, weightKg: 1000, pickupAddress: "Korvon market, gate 3", pickupArea: "Korvon", dropoffArea: "Centre", readyAt: inHours(1), goodsPaymentAgreed: false, ...more,
});

/** Two approved drivers, a supplier with delivery on, a buyer and a small-truck size priced in Dushanbe. */
export async function market() {
  await resetDatabase();
  const admin = await person({ role: "admin" });
  await deliveryOn(admin.id);
  const small = await size("Small truck", 1500, { dushanbe: 150 });
  const large = await size("Large truck", 5000, { dushanbe: 400 });
  const yard = await supplier();
  const buyer = await person({ name: "Buyer Name" });
  return { admin, small, large, yard, buyer, a: await driver(small.id, { name: "Driver A" }), b: await driver(small.id, { name: "Driver B" }) };
}
export type Market = Awaited<ReturnType<typeof market>>;

/** Posts a load for a new confirmed order and returns both ids. */
export async function post(m: Market, more: object = {}, yard = m.yard) {
  const o = await order(yard.id, m.buyer.id);
  const res = await http().post(`/v1/supplier/orders/${o.id}/loads`).set(bearer(yard.staff.token)).send(loadBody(m.small.id, more)).expect(201);
  return { orderId: o.id, loadId: res.body.id as string };
}
export const ask = (loadId: string, token: string, arriveAt = inHours(1)) => http().put(`/v1/board/${loadId}/request`).set(bearer(token)).send({ arriveAt });
export const candidates = async (loadId: string, token: string, sort = "soonest") =>
  (await http().get(`/v1/supplier/loads/${loadId}/candidates?sort=${sort}`).set(bearer(token)).expect(200)).body as { requestId: string; name: string }[];
export async function choose(loadId: string, token: string, name: string) {
  const found = (await candidates(loadId, token)).find((c) => c.name === name);
  if (!found) throw new Error(`${name} isn't a candidate`);
  return http().post(`/v1/supplier/loads/${loadId}/choose`).set(bearer(token)).send({ requestId: found.requestId });
}
/** A load Driver A was chosen for. */
export async function assigned(m: Market, more: object = {}) {
  const ids = await post(m, more);
  await ask(ids.loadId, m.a.token).expect(200);
  const res = await choose(ids.loadId, m.yard.staff.token, "Driver A");
  if (res.status !== 200) throw new Error(JSON.stringify(res.body));
  return ids;
}
export const step = (loadId: string, token: string, name: "cancel" | "picked-up" | "delivered") => http().post(`/v1/my-loads/${loadId}/${name}`).set(bearer(token));

export const PLACE = { city: "dushanbe", address: "Korvon market, gate 3", area: "Korvon", note: "9 to 18" };
/** The supplier offers all three ways in Dushanbe. */
export const offerAll = (m: Market) =>
  http().patch("/v1/supplier/delivery-settings").set(bearer(m.yard.staff.token)).send({ covered: true, buyerDriver: true, pickup: true, pickups: [PLACE] }).expect(200);
export const handover = (orderId: string, token: string, more: object = {}) =>
  http().put(`/v1/supplier/orders/${orderId}/handover`).set(bearer(token)).send({ weightKg: 1000, pickupAddress: "Korvon market, gate 3", pickupArea: "Korvon", readyAt: inHours(1), goodsPaymentAgreed: false, ...more });
export const buyerPosts = (orderId: string, token: string, sizeId: string) => http().post(`/v1/buyer/orders/${orderId}/loads`).set(bearer(token)).send({ sizeId, dropoffArea: "Centre" });
export const arrangement = async (orderId: string, token: string) => (await http().get(`/v1/buyer/orders/${orderId}/arrangement`).set(bearer(token)).expect(200)).body;
/** An order whose driver the buyer chooses, on the board. */
export async function buyersLoad(m: Market) {
  await offerAll(m);
  const { id: orderId } = await order(m.yard.id, m.buyer.id, { way: "buyer_driver" });
  await handover(orderId, m.yard.staff.token).expect(200);
  const res = await buyerPosts(orderId, m.buyer.token, m.small.id).expect(201);
  return { orderId, loadId: res.body.load.id as string };
}
export async function buyerChooses(orderId: string, loadId: string, token: string, name: string) {
  const { candidates: list } = await arrangement(orderId, token);
  return http().post(`/v1/buyer/loads/${loadId}/choose`).set(bearer(token)).send({ requestId: list.find((c: { name: string }) => c.name === name).requestId });
}

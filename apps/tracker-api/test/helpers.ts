import { prisma, type DeliveryWay, type Language, type OrderStatus } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { createApp } from "../src/app";

export const http = () => request(createApp());
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const inMinutes = (minutes: number, from = Date.now()) => new Date(from + minutes * MINUTE);
/** As buyers see times: rounded up to 5 minutes. */
export const shown = (date: Date) => new Date(Math.ceil(date.getTime() / (5 * MINUTE)) * 5 * MINUTE).toISOString();
const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

export async function resetDatabase() {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
}

let phone = 0;
export async function person(data: { phone?: string; proved?: boolean; language?: Language } = {}) {
  const user = await prisma.user.create({
    data: { phone: data.phone ?? `+9929${String(++phone).padStart(8, "0")}`, phoneVerifiedAt: data.proved === false ? null : new Date(), language: data.language ?? "en" },
  });
  return { id: user.id, phone: user.phone, token: (await signAccessToken(user.id)).token };
}

/** A verified supplier with one staff member. */
export async function supplier(name = "Yard", trackDeliveries = false) {
  const row = await prisma.supplier.create({ data: { name, status: "verified", location: t("Korvon"), phones: [], languages: ["ru"], cities: ["dushanbe"], trackDeliveries } });
  const staff = await person();
  await prisma.staffMembership.create({ data: { userId: staff.id, supplierId: row.id } });
  return { id: row.id, token: staff.token };
}

export const ownDriver = (supplierId: string, phone: string) => prisma.ownDriver.create({ data: { supplierId, name: "Rustam", phone, vehicle: "Porter", plate: "1234AB01" } });

type OrderData = { status?: OrderStatus; way?: DeliveryWay; ownDriverId?: string; leftMinutesAgo?: number; on?: boolean };
/** An order on the way unless said otherwise. */
export async function order(supplierId: string, buyerId: string, { status = "out_for_delivery", way = "supplier", ownDriverId, leftMinutesAgo = 10, on }: OrderData = {}) {
  const left = status === "placed" || status === "confirmed" ? null : inMinutes(-leftMinutesAgo);
  const row = await prisma.order.create({
    data: {
      supplierId, buyerId, total: 100, paymentMethod: "cod", status, way, city: "dushanbe", deliveryAddress: "12 Lenin Street", ownDriverId, goodsPickedUpAt: left,
      goodsDeliveredAt: status === "delivered" ? new Date() : null, tracking: on === undefined ? undefined : { create: { chosen: on } },
    },
  });
  return row.id;
}

export const as = (token: string) => {
  const auth = { Authorization: `Bearer ${token}` };
  return {
    get: (path: string) => http().get(`/v1${path}`).set(auth),
    put: (path: string, body: object) => http().put(`/v1${path}`).set(auth).send(body),
  };
};

/** A supplier, their driver and a buyer. */
export async function yard() {
  await resetDatabase();
  const shop = await supplier();
  const rustam = await person();
  const buyer = await person();
  const { id: driverId } = await ownDriver(shop.id, rustam.phone);
  const seen = async (orderId: string, token = buyer.token) => (await as(token).get(`/buyer/orders/${orderId}/tracking`).expect(200)).body;
  return { shop, rustam, buyer, driverId, seen };
}
export type Yard = Awaited<ReturnType<typeof yard>>;
export const trackingRow = (orderId: string) => prisma.tracking.findUnique({ where: { orderId } });

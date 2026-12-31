import { prisma, type DeliveryWay, type OrderStatus } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const t = (en: string) => ({ en, ru: en, tj: en });
let supplierId: string;
let buyerId: string;
let token: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  supplierId = (await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } })).id;
  buyerId = (await prisma.user.create({ data: { phone: "+992900000002" } })).id;
  token = (await signAccessToken((await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } })).id)).token;
});

const order = (way: DeliveryWay, status: OrderStatus, more: object = {}) =>
  prisma.order.create({ data: { buyerId, supplierId, total: 1, paymentMethod: "cod", status, city: "khujand", deliveryAddress: "", way, ...more } });
const call = (method: "get" | "patch", id: string) => request(app)[method](`/v1/orders/${id}`).set({ Authorization: `Bearer ${token}` });

it("offers the step that fits the way", async () => {
  const next = async (way: DeliveryWay, status: OrderStatus) => (await call("get", (await order(way, status)).id).expect(200)).body.nextStatus;
  expect(await next("pickup", "placed")).toBe("confirmed");
  expect(await next("pickup", "confirmed")).toBe("delivered");
  expect(await next("buyer_driver", "placed")).toBe("confirmed");
  expect(await next("buyer_driver", "confirmed")).toBeNull();
  expect(await next("supplier", "confirmed")).toBe("out_for_delivery");
});

it("moves only by that step", async () => {
  const { id } = await order("pickup", "confirmed", { pickupAddress: "Yard 1", pickupReadyAt: new Date("2026-12-31T05:00:00Z") });
  await call("patch", id).send({ status: "out_for_delivery" }).expect(409);
  const res = await call("patch", id).send({ status: "delivered" }).expect(200);
  expect(res.body).toMatchObject({ status: "delivered", pickup: { address: "Yard 1", note: null, readyAt: "2026-12-31T05:00:00.000Z" }, nextStatus: null });
});

it("says when the buyer waits for the details, and when the supplier can take over", async () => {
  const waiting = await order("buyer_driver", "confirmed");
  expect((await call("get", waiting.id)).body).toMatchObject({ needsHandover: true, canTakeOver: true });
  await prisma.handover.create({ data: { orderId: waiting.id, weightKg: 100, pickupAddress: "Yard 1", pickupArea: "Bazaar", readyAt: new Date() } });
  expect((await call("get", waiting.id)).body).toMatchObject({ needsHandover: false, canTakeOver: true });
  expect((await call("get", (await order("supplier", "confirmed")).id)).body).toMatchObject({ needsHandover: false, canTakeOver: false });
  expect((await call("get", (await order("pickup", "delivered")).id)).body).toMatchObject({ canTakeOver: false });
});

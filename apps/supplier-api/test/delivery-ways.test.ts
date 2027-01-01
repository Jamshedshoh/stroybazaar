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
  expect(await next("supplier_priced", "placed")).toBe("confirmed");
  expect(await next("supplier_priced", "confirmed")).toBeNull();
  expect(await next("supplier_priced", "cancelled")).toBeNull();
  expect(await next("supplier", "confirmed")).toBe("out_for_delivery");
});

it("moves only by that step", async () => {
  const { id } = await order("pickup", "confirmed", { pickupAddress: "Yard 1", pickupReadyAt: new Date("2026-12-31T05:00:00Z") });
  await call("patch", id).send({ status: "out_for_delivery" }).expect(409);
  const res = await call("patch", id).send({ status: "delivered" }).expect(200);
  expect(res.body).toMatchObject({ status: "delivered", pickup: { address: "Yard 1", note: null, readyAt: "2026-12-31T05:00:00.000Z" }, nextStatus: null });
});

it("says when a driver can be named, and when the supplier can take it over", async () => {
  const can = async (way: DeliveryWay, status: OrderStatus, more: object = {}) => {
    const { canNameDriver, canTakeOver } = (await call("get", (await order(way, status, more)).id).expect(200)).body;
    return [canNameDriver, canTakeOver];
  };
  expect(await can("supplier", "confirmed")).toEqual([true, false]);
  expect(await can("supplier", "out_for_delivery")).toEqual([false, false]);
  expect(await can("supplier_priced", "confirmed")).toEqual([false, true]);
  expect(await can("supplier_priced", "confirmed", { deliveryPrice: 5, deliveryAcceptedAt: new Date() })).toEqual([true, false]);
  expect(await can("pickup", "confirmed")).toEqual([false, true]);
  expect(await can("pickup", "delivered")).toEqual([false, false]);
});

it("doesn't send goods before the buyer accepted the delivery price, and counts no cancelled order", async () => {
  const { id } = await order("supplier_priced", "confirmed", { deliveryPrice: 5, deliveryPricedAt: new Date() });
  expect((await call("patch", id).send({ status: "out_for_delivery" }).expect(409)).body.code).toBe("INVALID_STATUS_TRANSITION");
  await order("supplier_priced", "cancelled", { cancelledAt: new Date(), cancelledBy: "supplier", cancelReason: "No driver" });
  const { body } = await request(app).get("/v1/dashboard").set({ Authorization: `Bearer ${token}` }).expect(200);
  expect(body).toMatchObject({ orders: { toHandle: 1, completed: 0 }, revenue: { allTime: 0 } });
});

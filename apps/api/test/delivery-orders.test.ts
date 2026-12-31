import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: en, tj: en });

let supplierId: string;
let buyerId: string;
let staffToken: string;
let buyerToken: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  supplierId = (await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } })).id;
  const staff = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } });
  const buyer = await prisma.user.create({ data: { phone: "+992900000002" } });
  buyerId = buyer.id;
  staffToken = (await signAccessToken(staff.id)).token;
  buyerToken = (await signAccessToken(buyer.id)).token;
});

async function orderWithLoad(orderStatus: "confirmed" | "out_for_delivery", loadStatus?: "open" | "assigned" | "picked_up") {
  const order = await prisma.order.create({
    data: { buyerId, supplierId, total: 100, paymentMethod: "bank_transfer", status: orderStatus, city: "khujand", deliveryAddress: "12 Lenin Street" },
  });
  if (loadStatus) {
    await prisma.orderDelivery.create({ data: { orderId: order.id, loadId: "load", status: loadStatus } });
  }
  return order;
}
const deliveryOf = (orderId: string) => prisma.orderDelivery.findUniqueOrThrow({ where: { orderId } });
const move = (orderId: string, status: string) => http().patch(`/v1/orders/${orderId}`).set(bearer(staffToken)).send({ status });

describe("PATCH /orders/:id with a load", () => {
  it("works as before without one", async () => {
    const order = await orderWithLoad("confirmed");
    const res = await move(order.id, "out_for_delivery").expect(200);
    expect(res.body.status).toBe("out_for_delivery");
  });

  it("cancels a load still on the board: the supplier delivers it themselves", async () => {
    const order = await orderWithLoad("confirmed", "open");
    await move(order.id, "out_for_delivery").expect(200);
    const delivery = await deliveryOf(order.id);
    // loadBehind: delivery-api ends the load itself.
    expect(delivery).toMatchObject({ status: "cancelled", loadBehind: true });
    expect(delivery.endedAt).not.toBeNull();
    expect(delivery.endedById).not.toBeNull();
  });

  it.each([["confirmed", "assigned", "out_for_delivery"], ["out_for_delivery", "picked_up", "delivered"]] as const)(
    "refuses while a driver has it (order %s, load %s)",
    async (orderStatus, loadStatus, next) => {
      const order = await orderWithLoad(orderStatus, loadStatus);
      const res = await move(order.id, next).expect(409);
      expect(res.body.code).toBe("DRIVER_HAS_LOAD");
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(orderStatus);
      expect(await deliveryOf(order.id)).toMatchObject({ status: loadStatus, loadBehind: false });
    },
  );
});

describe("POST /orders/:id/confirm-receipt with a load", () => {
  const receive = (orderId: string) => http().post(`/v1/orders/${orderId}/confirm-receipt`).set(bearer(buyerToken)).expect(200);

  it.each([["confirmed", "open", "cancelled"], ["confirmed", "assigned", "cancelled"], ["out_for_delivery", "picked_up", "delivered"]] as const)(
    "order %s with a load %s: the load ends %s",
    async (orderStatus, loadStatus, ended) => {
      const order = await orderWithLoad(orderStatus, loadStatus);
      await receive(order.id);
      expect(await deliveryOf(order.id)).toMatchObject({ status: ended, loadBehind: true, endedById: buyerId });
    },
  );

  it("changes nothing the second time", async () => {
    const order = await orderWithLoad("out_for_delivery", "picked_up");
    await receive(order.id);
    const first = await deliveryOf(order.id);
    await receive(order.id);
    expect(await deliveryOf(order.id)).toEqual(first);
  });
});

describe("an order whose delivery ended before", () => {
  it("moves by hand without touching the old delivery", async () => {
    const order = await orderWithLoad("confirmed", "open");
    await prisma.orderDelivery.update({ where: { orderId: order.id }, data: { status: "expired" } });
    await move(order.id, "out_for_delivery").expect(200);
    expect(await deliveryOf(order.id)).toMatchObject({ status: "expired", loadBehind: false });
  });
});

describe("GET /orders", () => {
  it("says which orders a StroyBazaar driver brings, or is being looked for", async () => {
    const plain = await orderWithLoad("confirmed");
    const open = await orderWithLoad("confirmed", "open");
    const ended = await orderWithLoad("confirmed", "open");
    await prisma.orderDelivery.update({ where: { orderId: ended.id }, data: { status: "expired" } });
    const list = (await http().get("/v1/orders").set(bearer(buyerToken)).expect(200)).body as { id: string; hasDelivery: boolean }[];
    const has = (id: string) => list.find((o) => o.id === id)!.hasDelivery;
    expect([has(plain.id), has(open.id), has(ended.id)]).toEqual([false, true, false]);
  });
});

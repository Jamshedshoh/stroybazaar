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
let sizeId: string;
let driverId: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  supplierId = (await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } })).id;
  const staff = await prisma.user.create({ data: { phone: "+992900000001", memberships: { create: { supplierId } } } });
  const buyer = await prisma.user.create({ data: { phone: "+992900000002" } });
  const person = await prisma.user.create({ data: { phone: "+992900000003" } });
  buyerId = buyer.id;
  staffToken = (await signAccessToken(staff.id)).token;
  buyerToken = (await signAccessToken(buyer.id)).token;
  sizeId = (await prisma.vehicleSize.create({ data: { name: t("Small truck"), maxKg: 1500 } })).id;
  const photo = await prisma.driverPhoto.create({ data: { userId: person.id, mime: "image/png", bytes: new Uint8Array([1]) } });
  driverId = (
    await prisma.driver.create({
      data: { userId: person.id, status: "approved", name: "Driver", sizeId, capacityKg: 1500, plate: "1234AB01", cities: ["khujand"], licencePhotoId: photo.id, vehiclePhotoId: photo.id },
    })
  ).id;
});

async function orderWithLoad(orderStatus: "confirmed" | "out_for_delivery", loadStatus?: "open" | "assigned" | "picked_up") {
  const order = await prisma.order.create({
    data: { buyerId, supplierId, total: 100, paymentMethod: "bank_transfer", status: orderStatus, city: "khujand", deliveryAddress: "12 Lenin Street" },
  });
  if (loadStatus) {
    await prisma.load.create({
      data: {
        orderId: order.id, activeOrderId: order.id, supplierId, city: "khujand", sizeId, price: 150, weightKg: 500,
        pickupAddress: "Yard 1", pickupArea: "Bazaar", dropoffArea: "Centre", readyAt: new Date(), status: loadStatus,
        driverId: loadStatus === "open" ? null : driverId,
        requests: { create: { driverId, arriveAt: new Date(), status: loadStatus === "open" ? "waiting" : "chosen" } },
      },
    });
  }
  return order;
}
const loadOf = (orderId: string) => prisma.load.findFirstOrThrow({ where: { orderId }, include: { requests: true, events: true } });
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
    const load = await loadOf(order.id);
    expect(load).toMatchObject({ status: "cancelled", activeOrderId: null });
    expect(load.closedAt).not.toBeNull();
    expect(load.requests[0]!.status).toBe("not_chosen");
    expect(load.events.map((e) => e.kind)).toEqual(["cancelled"]);
  });

  it.each([["confirmed", "assigned", "out_for_delivery"], ["out_for_delivery", "picked_up", "delivered"]] as const)(
    "refuses while a driver has it (order %s, load %s)",
    async (orderStatus, loadStatus, next) => {
      const order = await orderWithLoad(orderStatus, loadStatus);
      const res = await move(order.id, next).expect(409);
      expect(res.body.code).toBe("DRIVER_HAS_LOAD");
      expect((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(orderStatus);
      expect((await loadOf(order.id)).status).toBe(loadStatus);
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
      const load = await loadOf(order.id);
      expect(load).toMatchObject({ status: ended, activeOrderId: null });
      expect(load.deliveredAt !== null).toBe(ended === "delivered");
      expect(load.events.map((e) => e.kind)).toEqual([ended]);
    },
  );

  it("changes nothing the second time", async () => {
    const order = await orderWithLoad("out_for_delivery", "picked_up");
    await receive(order.id);
    const first = await loadOf(order.id);
    await receive(order.id);
    expect(await loadOf(order.id)).toEqual(first);
  });
});

describe("GET /orders", () => {
  it("says which orders a StroyBazaar driver brings, or is being looked for", async () => {
    const plain = await orderWithLoad("confirmed");
    const open = await orderWithLoad("confirmed", "open");
    const ended = await orderWithLoad("confirmed", "open");
    await prisma.load.updateMany({ where: { orderId: ended.id }, data: { status: "expired", activeOrderId: null } });
    const list = (await http().get("/v1/orders").set(bearer(buyerToken)).expect(200)).body as { id: string; hasDelivery: boolean }[];
    const has = (id: string) => list.find((o) => o.id === id)!.hasDelivery;
    expect([has(plain.id), has(open.id), has(ended.id)]).toEqual([false, true, false]);
  });
});

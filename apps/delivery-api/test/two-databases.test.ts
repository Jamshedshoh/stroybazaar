import { prisma, type OrderStatus } from "@stroybazaar/db";
import { deliveryDatabaseUrl, stroyporter, type LoadStatus } from "@stroybazaar/delivery-db";
import { moveOrderByHand, receiveOrder } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { settle } from "../src/loads";
import { ask, bearer, choose, http, market, post, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});

const step = (loadId: string, name: "picked-up" | "delivered") => http().post(`/v1/my-loads/${loadId}/${name}`).set(bearer(m.a.token));
const orderOf = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { delivery: true } });
const loadOf = (id: string) => stroyporter.load.findUniqueOrThrow({ where: { id }, include: { events: { orderBy: { createdAt: "asc" } }, requests: true } });
const receive = (orderId: string) => receiveOrder(orderId, ["confirmed", "out_for_delivery", "delivered"], m.buyer.id);

/** A load at the given step, through the API. */
async function loadAt(status: "open" | "assigned" | "picked_up") {
  const ids = await post(m);
  await ask(ids.loadId, m.a.token).expect(200);
  if (status !== "open") expect((await choose(ids.loadId, m.yard.staff.token, "Driver A")).status).toBe(200);
  if (status === "picked_up") await step(ids.loadId, "picked-up").expect(200);
  return ids;
}

describe("the order's row about its delivery", () => {
  it("follows every step of the load", async () => {
    const { orderId, loadId } = await loadAt("open");
    expect((await orderOf(orderId)).delivery).toMatchObject({ loadId, status: "open", loadBehind: false });
    await choose(loadId, m.yard.staff.token, "Driver A");
    expect((await orderOf(orderId)).delivery!.status).toBe("assigned");
    await step(loadId, "picked-up").expect(200);
    expect(await orderOf(orderId)).toMatchObject({ status: "out_for_delivery", delivery: { status: "picked_up" } });
    await step(loadId, "delivered").expect(200);
    expect(await orderOf(orderId)).toMatchObject({ status: "delivered", delivery: { status: "delivered" } });
    expect((await loadOf(loadId)).orderBehind).toBeNull();
  });

  it("points at the new load after the first was cancelled", async () => {
    const { orderId, loadId } = await loadAt("open");
    await http().post(`/v1/supplier/loads/${loadId}/cancel`).set(bearer(m.yard.staff.token)).expect(200);
    expect((await orderOf(orderId)).delivery).toMatchObject({ loadId, status: "cancelled" });
    const again = await http().post(`/v1/supplier/orders/${orderId}/loads`).set(bearer(m.yard.staff.token))
      .send({ sizeId: m.small.id, weightKg: 100, pickupAddress: "A", pickupArea: "B", dropoffArea: "C", readyAt: new Date().toISOString(), goodsPaymentAgreed: false }).expect(201);
    expect((await orderOf(orderId)).delivery).toMatchObject({ loadId: again.body.id, status: "open" });
  });
});

describe("an order that ends its delivery itself", () => {
  it("moved by the supplier: the load is off the board at the next look, with who and when", async () => {
    const { orderId, loadId } = await loadAt("open");
    await moveOrderByHand(orderId, "confirmed", "out_for_delivery", m.yard.staff.id);
    expect((await http().get("/v1/board").set(bearer(m.b.token)).expect(200)).body).toEqual([]);
    const load = await loadOf(loadId);
    expect(load).toMatchObject({ status: "cancelled", activeOrderId: null });
    expect(load.requests[0]!.status).toBe("not_chosen");
    expect(load.events.at(-1)).toMatchObject({ kind: "cancelled", actorId: m.yard.staff.id });
    const order = await orderOf(orderId);
    expect(order).toMatchObject({ status: "out_for_delivery", delivery: { status: "cancelled", loadBehind: false } });
    expect(load.closedAt).toEqual(order.delivery!.endedAt);
  });

  it.each([["open", "cancelled"], ["assigned", "cancelled"], ["picked_up", "delivered"]] as const)("received by the buyer with a load %s: it ends %s", async (at, ended) => {
    const { orderId, loadId } = await loadAt(at);
    await receive(orderId);
    await settle();
    expect(await loadOf(loadId)).toMatchObject({ status: ended, activeOrderId: null });
    expect(await orderOf(orderId)).toMatchObject({ status: "confirmed_receipt", delivery: { status: ended, loadBehind: false } });
  });

  it("refuses the driver's step on it", async () => {
    const { orderId, loadId } = await loadAt("assigned");
    await receive(orderId);
    expect((await step(loadId, "picked-up").expect(409)).body.code).toBe("LOAD_CHANGED");
    expect((await orderOf(orderId)).status).toBe("confirmed_receipt");
  });
});

describe("a step cut off after the load was saved and before the order was", () => {
  const cutOff = (loadId: string, data: object) => stroyporter.load.update({ where: { id: loadId }, data: { ...data, orderBehind: "cut-off" } });

  it.each<[string, "assigned" | "picked_up", object, OrderStatus, LoadStatus]>([
    ["picked up", "assigned", { status: "picked_up", pickedUpAt: new Date() }, "out_for_delivery", "picked_up"],
    ["delivered", "picked_up", { status: "delivered", activeOrderId: null, deliveredAt: new Date(), closedAt: new Date() }, "delivered", "delivered"],
    ["taken back by an admin", "picked_up", { status: "cancelled", activeOrderId: null, closedAt: new Date() }, "confirmed", "cancelled"],
    ["dropped", "assigned", { status: "open", driverId: null, arriveAt: null }, "confirmed", "open"],
  ])("%s: the order follows at the next request", async (_name, at, data, orderStatus, status) => {
    const { orderId, loadId } = await loadAt(at);
    await cutOff(loadId, data);
    await http().get("/v1/driver").set(bearer(m.b.token)).expect(200);
    expect(await orderOf(orderId)).toMatchObject({ status: orderStatus, delivery: { status } });
    expect((await loadOf(loadId)).orderBehind).toBeNull();
  });

  it("posted, and the supplier has sent the order meanwhile: the load is taken off the board", async () => {
    const { orderId, loadId } = await loadAt("open");
    await prisma.orderDelivery.delete({ where: { orderId } });
    await cutOff(loadId, {});
    await moveOrderByHand(orderId, "confirmed", "out_for_delivery", m.yard.staff.id);
    await settle();
    expect(await loadOf(loadId)).toMatchObject({ status: "cancelled", activeOrderId: null, orderBehind: null });
    expect(await orderOf(orderId)).toMatchObject({ status: "out_for_delivery", delivery: { status: "cancelled" } });
  });

  it("picked up, and the buyer has confirmed receipt meanwhile: the load ends delivered", async () => {
    const { orderId, loadId } = await loadAt("assigned");
    await cutOff(loadId, { status: "picked_up", pickedUpAt: new Date() });
    await receive(orderId);
    await settle();
    expect(await loadOf(loadId)).toMatchObject({ status: "delivered", orderBehind: null });
    expect(await orderOf(orderId)).toMatchObject({ status: "confirmed_receipt", delivery: { status: "delivered", loadBehind: false } });
  });

  it("settles once however many requests come at the same time", async () => {
    const { orderId, loadId } = await loadAt("assigned");
    await receive(orderId);
    await Promise.all(Array.from({ length: 8 }, () => settle()));
    expect((await loadOf(loadId)).events.filter((event) => event.kind === "cancelled")).toHaveLength(1);
  });
});

describe("both sides at once", () => {
  it("pick-up against the buyer's receipt: the two always agree afterwards", async () => {
    for (let round = 0; round < 10; round++) {
      const { orderId, loadId } = await loadAt("assigned");
      const [pickedUp] = await Promise.all([step(loadId, "picked-up"), receive(orderId)]);
      await settle();
      const [load, order] = [await loadOf(loadId), await orderOf(orderId)];
      expect(order.status).toBe("confirmed_receipt");
      expect(load.status).toBe(pickedUp.status === 200 ? "delivered" : "cancelled");
      expect(order.delivery).toMatchObject({ status: load.status, loadBehind: false });
    }
  });

  it("choosing a driver against the supplier sending it themselves: one of them wins", async () => {
    for (let round = 0; round < 10; round++) {
      const { orderId, loadId } = await loadAt("open");
      const [chosen, moved] = await Promise.allSettled([choose(loadId, m.yard.staff.token, "Driver A"), moveOrderByHand(orderId, "confirmed", "out_for_delivery", m.yard.staff.id)]);
      await settle();
      const [load, order] = [await loadOf(loadId), await orderOf(orderId)];
      const won = chosen.status === "fulfilled" && chosen.value.status === 200;
      expect(won).toBe(moved.status === "rejected");
      expect([load.status, order.status]).toEqual(won ? ["assigned", "confirmed"] : ["cancelled", "out_for_delivery"]);
      // The driver is free again for the next round.
      await stroyporter.load.updateMany({ data: { status: "cancelled", activeOrderId: null } });
    }
  });
});

describe("where the delivery database is", () => {
  it("is `stroyporter` beside the development database, and must be named in production", () => {
    expect(deliveryDatabaseUrl({ DATABASE_URL: "postgresql://u:p@localhost:5433/stroybazaar?schema=public" })).toBe("postgresql://u:p@localhost:5433/stroyporter?schema=public");
    expect(deliveryDatabaseUrl({ DATABASE_URL: "postgresql://a/b", DELIVERY_DATABASE_URL: "postgresql://c/d" })).toBe("postgresql://c/d");
    expect(() => deliveryDatabaseUrl({ NODE_ENV: "production", DATABASE_URL: "postgresql://a/b" })).toThrow(/DELIVERY_DATABASE_URL/);
  });
});

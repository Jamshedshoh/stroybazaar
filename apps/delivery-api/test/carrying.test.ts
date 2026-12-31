import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { receiveOrder } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { ask, assigned, bearer, candidates, choose, http, loadBody, market, order, person, post, step, type Market } from "./helpers";
import { expireLoads } from "../src/upkeep";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const orderStatus = async (id: string) => (await prisma.order.findUniqueOrThrow({ where: { id } })).status;
const mine = (loadId: string, token = m.a.token) => http().get(`/v1/my-loads/${loadId}`).set(bearer(token));

describe("the driver's steps", () => {
  it("move the order", async () => {
    const { loadId, orderId } = await assigned(m);
    await step(loadId, m.a.token, "picked-up").expect(200);
    expect(await orderStatus(orderId)).toBe("out_for_delivery");
    const res = await step(loadId, m.a.token, "delivered").expect(200);
    expect(res.body.status).toBe("delivered");
    expect(await orderStatus(orderId)).toBe("delivered");
  });

  it("go in order", async () => {
    const { loadId } = await assigned(m);
    expect((await step(loadId, m.a.token, "delivered").expect(409)).body.code).toBe("LOAD_CHANGED");
    await step(loadId, m.a.token, "picked-up").expect(200);
    await step(loadId, m.a.token, "picked-up").expect(409);
    expect((await step(loadId, m.a.token, "cancel").expect(409)).body.code).toBe("LOAD_CHANGED");
  });

  it("belong to the chosen driver, who may carry on after being suspended", async () => {
    const { loadId } = await assigned(m);
    await step(loadId, m.b.token, "picked-up").expect(404);
    await stroyporter.driver.update({ where: { id: m.a.driverId }, data: { status: "suspended" } });
    await step(loadId, m.a.token, "picked-up").expect(200);
  });

  it("answer clearly after the buyer confirmed receipt", async () => {
    const { loadId, orderId } = await assigned(m);
    await step(loadId, m.a.token, "picked-up").expect(200);
    await receiveOrder(orderId, ["out_for_delivery"], m.buyer.id);
    expect((await step(loadId, m.a.token, "delivered").expect(409)).body.code).toBe("LOAD_CHANGED");
    expect((await mine(loadId)).body.status).toBe("delivered");
  });

  it("mark a late pickup", async () => {
    const { loadId } = await assigned(m);
    await stroyporter.load.update({ where: { id: loadId }, data: { arriveAt: new Date(Date.now() - 31 * 60_000) } });
    await step(loadId, m.a.token, "picked-up").expect(200);
    await step(loadId, m.a.token, "delivered").expect(200);
    const next = await post(m);
    await ask(next.loadId, m.a.token).expect(200);
    expect((await candidates(next.loadId, m.yard.staff.token))[0]).toMatchObject({ late: 1, delivered: 1 });
  });

  it("cancelling puts the load back and counts", async () => {
    const { loadId, orderId } = await assigned(m);
    await step(loadId, m.a.token, "cancel").expect(200);
    expect(await orderStatus(orderId)).toBe("confirmed");
    expect((await stroyporter.load.findUniqueOrThrow({ where: { id: loadId } })).status).toBe("open");
    await ask(loadId, m.a.token).expect(200);
    expect((await candidates(loadId, m.yard.staff.token))[0]).toMatchObject({ cancelled: 1 });
  });
});

describe("a driver's load", () => {
  it("shows the addresses, note and both phones once chosen", async () => {
    const { loadId } = await assigned(m, { note: "Ring at the gate" });
    const res = await mine(loadId).expect(200);
    expect(res.body).toMatchObject({
      pickupAddress: "Korvon market, gate 3", deliveryAddress: "12 Lenin Street, flat 7", note: "Ring at the gate",
      supplier: { name: "Yard", phones: ["+992 372 1"] }, buyer: { name: "Buyer Name", phone: m.buyer.phone }, dontCollect: false, price: 150,
    });
    await mine(loadId, m.b.token).expect(404);
  });

  it("says not to collect money on cash on delivery orders", async () => {
    const o = await order(m.yard.id, m.buyer.id, { paymentMethod: "cod" });
    const res = await http().post(`/v1/supplier/orders/${o.id}/loads`).set(bearer(m.yard.staff.token)).send(loadBody(m.small.id, { goodsPaymentAgreed: true }));
    await ask(res.body.id, m.a.token).expect(200);
    await choose(res.body.id, m.yard.staff.token, "Driver A");
    expect((await mine(res.body.id)).body.dontCollect).toBe(true);
  });

  it("hides phones and addresses a day after it ended", async () => {
    const { loadId } = await assigned(m);
    await step(loadId, m.a.token, "picked-up");
    await step(loadId, m.a.token, "delivered");
    expect((await mine(loadId)).body.buyer.phone).toBe(m.buyer.phone);
    await stroyporter.load.update({ where: { id: loadId }, data: { closedAt: new Date(Date.now() - 25 * 3_600_000) } });
    const json = JSON.stringify((await mine(loadId).expect(200)).body);
    for (const secret of [m.buyer.phone, "+992 372", "Lenin", "gate 3"]) expect(json).not.toContain(secret);
  });

  it("lists waiting, chosen, not chosen and past loads", async () => {
    const chosen = await assigned(m);
    const waiting = await post(m);
    await ask(waiting.loadId, m.a.token, new Date(Date.now() + 10 * 3_600_000).toISOString()).expect(200);
    const res = await http().get("/v1/my-loads").set(bearer(m.a.token)).expect(200);
    const seen = Object.fromEntries(res.body.map((l: { id: string; mine: string }) => [l.id, l.mine]));
    expect(seen).toEqual({ [chosen.loadId]: "chosen", [waiting.loadId]: "waiting" });
  });
});

describe("the buyer's view", () => {
  const view = (orderId: string, token = m.buyer.token) => http().get(`/v1/buyer/orders/${orderId}/delivery`).set(bearer(token));

  it("shows the driver, never the price", async () => {
    const { orderId } = await assigned(m);
    const res = await view(orderId).expect(200);
    expect(res.body.delivery).toMatchObject({ status: "assigned", driver: { name: "Driver A", phone: m.a.phone, plate: "1234AB01" } });
    expect(JSON.stringify(res.body)).not.toContain("price");
  });

  it("is empty without a load or while drivers are asked, and private", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    expect((await view(o.id).expect(200)).body).toEqual({ delivery: null });
    const { orderId } = await post(m);
    expect((await view(orderId)).body.delivery).toMatchObject({ status: "open", driver: null });
    await view(orderId, (await person()).token).expect(404);
  });
});

describe("expiry", () => {
  it("ends open loads 24 hours after they were ready, not before", async () => {
    const { loadId, orderId } = await post(m);
    const { readyAt } = await stroyporter.load.findUniqueOrThrow({ where: { id: loadId } });
    const at = (ms: number) => new Date(readyAt.getTime() + 24 * 3_600_000 + ms);
    expect(await expireLoads(at(-1000))).toBe(0);
    expect(await expireLoads(at(1000))).toBe(1);
    expect(await stroyporter.load.findUniqueOrThrow({ where: { id: loadId } })).toMatchObject({ status: "expired", activeOrderId: null });
    expect(await orderStatus(orderId)).toBe("confirmed");
  });

  it("leaves a load with a driver alone, and posting again replaces a stale one", async () => {
    const { loadId } = await assigned(m);
    expect(await expireLoads(new Date(Date.now() + 100 * 3_600_000))).toBe(0);
    expect((await stroyporter.load.findUniqueOrThrow({ where: { id: loadId } })).status).toBe("assigned");
    const stale = await post(m);
    await stroyporter.load.update({ where: { id: stale.loadId }, data: { readyAt: new Date(Date.now() - 25 * 3_600_000) } });
    await http().post(`/v1/supplier/orders/${stale.orderId}/loads`).set(bearer(m.yard.staff.token)).send(loadBody(m.small.id)).expect(201);
  });
});

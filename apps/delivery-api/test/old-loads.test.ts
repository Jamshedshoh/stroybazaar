import { prisma } from "@stroybazaar/db";
import { receiveOrder } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { as, assigned, market, order, orderRow, person, sentSms, step, type Market } from "./helpers";
import { tellDrivers } from "../src/upkeep";
import { createNotify } from "../src/notices";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const loadRow = (id: string) => prisma.load.findUniqueOrThrow({ where: { id } });
const mine = (loadId: string, token = m.a.token) => as(token).get(`/my-loads/${loadId}`);

describe("a driver who had a load when the board closed", () => {
  it("picks it up and delivers it", async () => {
    const { loadId, orderId } = await assigned(m);
    expect((await step(loadId, m.a.token, "delivered").expect(409)).body.code).toBe("LOAD_CHANGED");
    await step(loadId, m.a.token, "picked-up").expect(200);
    expect((await orderRow(orderId)).status).toBe("out_for_delivery");
    await step(loadId, m.a.token, "cancel").expect(409);
    expect((await step(loadId, m.a.token, "delivered").expect(200)).body.status).toBe("delivered");
    expect((await orderRow(orderId)).status).toBe("delivered");
    expect((await as(m.a.token).get("/driver/me")).body.oldLoads).toBe(false);
  });

  it("does so after being suspended, and nobody else can", async () => {
    const { loadId } = await assigned(m);
    await step(loadId, m.b.token, "picked-up").expect(404);
    await prisma.driver.update({ where: { id: m.a.driverId }, data: { status: "suspended" } });
    expect((await as(m.a.token).get("/driver/me")).body.oldLoads).toBe(true);
    await step(loadId, m.a.token, "picked-up").expect(200);
  });

  it("sees addresses, phones and not to collect money, until a day after", async () => {
    const { loadId } = await assigned(m, { paymentMethod: "cod" });
    expect((await mine(loadId).expect(200)).body).toMatchObject({
      pickupAddress: "Korvon market, gate 3", deliveryAddress: "12 Lenin Street, flat 7", note: "Ring at the gate", buyer: { phone: m.buyer.phone }, dontCollect: true, price: 150,
    });
    await step(loadId, m.a.token, "picked-up");
    await step(loadId, m.a.token, "delivered");
    await prisma.load.update({ where: { id: loadId }, data: { closedAt: new Date(Date.now() - 25 * 3_600_000) } });
    const json = JSON.stringify((await mine(loadId).expect(200)).body);
    for (const secret of [m.buyer.phone, "+992 372", "Lenin", "gate 3"]) expect(json).not.toContain(secret);
    expect((await as(m.a.token).get("/my-loads").expect(200)).body).toMatchObject([{ id: loadId, done: true }]);
  });

  it("hears by SMS when the buyer's receipt ended it", async () => {
    const { loadId, orderId } = await assigned(m);
    await receiveOrder(orderId, ["confirmed"], m.buyer.id);
    expect((await loadRow(loadId)).status).toBe("cancelled");
    const sent: string[] = [];
    const notify = createNotify({ send: async ({ phone }) => void sent.push(phone) });
    await tellDrivers(notify);
    await tellDrivers(notify);
    expect(sent).toEqual([m.a.phone]);
  });
});

describe("doing without that driver", () => {
  it.each(["supplier", "buyer"] as const)("ends the load when the %s drops them, and the order goes on", async (by) => {
    const { loadId, orderId } = await assigned(m, { by });
    const token = by === "supplier" ? m.yard.staff.token : m.buyer.token;
    const [other, otherToken] = by === "supplier" ? (["buyer", m.buyer.token] as const) : (["supplier", m.yard.staff.token] as const);
    expect((await as(otherToken).post(`/${other}/loads/${loadId}/drop`)).status).toBeGreaterThanOrEqual(404);
    await as(token).post(`/${by}/loads/${loadId}/drop`).expect(204);
    expect(await loadRow(loadId)).toMatchObject({ status: "cancelled", activeOrderId: null });
    expect(await orderRow(orderId)).toMatchObject({ status: "confirmed", way: by === "supplier" ? "supplier" : "supplier_priced" });
    expect(sentSms.map((s) => s.phone)).toEqual([m.a.phone]);
    await step(loadId, m.a.token, "picked-up").expect(409);
    await as(token).post(`/${by}/loads/${loadId}/drop`).expect(409);
  });

  it("is the same when the driver gives it back or an admin ends it", async () => {
    const back = await assigned(m, { by: "buyer" });
    expect((await step(back.loadId, m.a.token, "cancel").expect(200)).body.status).toBe("cancelled");
    expect((await orderRow(back.orderId)).way).toBe("supplier_priced");
    const stuck = await assigned(m, { by: "buyer" });
    await step(stuck.loadId, m.a.token, "picked-up").expect(200);
    await as(m.admin.token).post(`/admin/loads/${stuck.loadId}/correct`, { status: "cancelled", reason: "Breakdown" }).expect(200);
    expect(await orderRow(stuck.orderId)).toMatchObject({ status: "confirmed", way: "supplier_priced" });
  });

  it("can't name an own driver while the old one has the order", async () => {
    const { orderId } = await assigned(m);
    const { body } = await as(m.yard.staff.token).post("/supplier/own-drivers", { name: "K", phone: "921112233", vehicle: "V", plate: "1", checked: true });
    const res = await as(m.yard.staff.token).put(`/supplier/orders/${orderId}/own-driver`, { ownDriverId: body.id, pickup: { address: "Gate" } }).expect(409);
    expect(res.body.code).toBe("DRIVER_HAS_LOAD");
    expect((await orderRow(orderId)).ownDriver).toBeNull();
  });
});

describe("what the two sides see", () => {
  it("is the driver; the buyer sees a price only when they pay it", async () => {
    const view = async (orderId: string) => (await as(m.buyer.token).get(`/buyer/orders/${orderId}/delivery`).expect(200)).body.delivery;
    const [theirs, own] = [await assigned(m), await assigned(m, { by: "buyer" })];
    expect(await view(theirs.orderId)).toMatchObject({ status: "assigned", youPay: null, canDrop: false, driver: { name: "Driver A", phone: m.a.phone } });
    expect(await view(own.orderId)).toMatchObject({ youPay: 150, canDrop: true });
    await as((await person()).token).get(`/buyer/orders/${own.orderId}/delivery`).expect(404);
    expect(await view((await order(m.yard.id, m.buyer.id)).id)).toBeNull();
    const { body } = await as(m.yard.staff.token).get(`/supplier/deliveries?orderIds=${theirs.orderId},${own.orderId},nobody`).expect(200);
    expect(Object.fromEntries(body.map((l: { orderId: string; canDrop: boolean }) => [l.orderId, l.canDrop]))).toEqual({ [theirs.orderId]: true, [own.orderId]: false });
  });

  it("is no board any more", async () => {
    const { id } = await order(m.yard.id, m.buyer.id);
    await as(m.yard.staff.token).post(`/supplier/orders/${id}/loads`, {}).expect(404);
    await as(m.a.token).get("/board").expect(404);
    await as(m.a.token).put("/driver", {}).expect(404);
  });
});

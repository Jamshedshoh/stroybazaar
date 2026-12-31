import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { arrangement, ask, bearer, buyerChooses, buyerPosts, buyersLoad, handover, http, market, offerAll, order, person, post, sentPushes, sentSms, step, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const buy = (path: string, body: object = {}, token = m.buyer.token) => http().post(`/v1/buyer${path}`).set(bearer(token)).send(body);
const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });

describe("asking drivers as the buyer", () => {
  it("waits for the supplier's details, then shows which vehicles fit", async () => {
    await offerAll(m);
    const o = await order(m.yard.id, m.buyer.id, { way: "buyer_driver" });
    expect(await arrangement(o.id, m.buyer.token)).toMatchObject({ handover: null, load: null, candidates: [], remindToChoose: false });
    expect((await buyerPosts(o.id, m.buyer.token, m.small.id).expect(409)).body.code).toBe("NO_DETAILS_YET");
    await handover(o.id, m.yard.staff.token, { weightKg: 2000 }).expect(200);
    const view = await arrangement(o.id, m.buyer.token);
    expect(view.handover).toMatchObject({ weightKg: 2000, pickupAddress: "Korvon market, gate 3" });
    expect(view.offers.map((x: { price: number; fits: boolean }) => [x.price, x.fits])).toEqual([[150, false], [400, true]]);
    expect((await buyerPosts(o.id, m.buyer.token, m.small.id).expect(422)).body.code).toBe("TOO_HEAVY");
  });

  it("posts, compares, chooses and gets the order; the driver is told who pays", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    const board = (await http().get("/v1/board").set(bearer(m.a.token)).expect(200)).body;
    expect(board[0]).toMatchObject({ id: loadId, arrangedBy: "buyer", price: 150 });
    expect(JSON.stringify(board)).not.toContain("Lenin");

    await ask(loadId, m.a.token).expect(200);
    await ask(loadId, m.b.token).expect(200);
    // One push for the first driver, none for the second (the first push was the supplier's details).
    expect(sentPushes).toHaveLength(2);
    const { candidates } = await arrangement(orderId, m.buyer.token);
    expect(candidates).toHaveLength(2);
    expect(JSON.stringify(candidates)).not.toContain(m.a.phone);

    const res = await buyerChooses(orderId, loadId, m.buyer.token, "Driver B");
    expect(res.body.load).toMatchObject({ status: "assigned", driver: { name: "Driver B", phone: m.b.phone } });
    expect(sentSms.map((s) => s.phone)).toEqual([m.b.phone]);
    expect((await http().get(`/v1/my-loads/${loadId}`).set(bearer(m.b.token))).body).toMatchObject({ arrangedBy: "buyer", deliveryAddress: "12 Lenin Street, flat 7", dontCollect: false });

    await step(loadId, m.b.token, "picked-up").expect(200);
    expect((await buy(`/loads/${loadId}/drop`).expect(409)).body.code).toBe("LOAD_CHANGED");
    await step(loadId, m.b.token, "delivered").expect(200);
    expect((await orderRow(orderId)).status).toBe("delivered");
    await buy(`/orders/${orderId}/rating`, { stars: 5 }).expect(201);
    expect((await prisma.driverRating.findFirstOrThrow()).by).toBe("buyer");
  });

  it("drops the driver, or stops asking, until pickup", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await ask(loadId, m.a.token).expect(200);
    await buyerChooses(orderId, loadId, m.buyer.token, "Driver A");
    expect((await buy(`/loads/${loadId}/drop`).expect(200)).body.load.status).toBe("open");
    expect((await prisma.loadEvent.findMany({ where: { loadId }, orderBy: { createdAt: "asc" } })).map((e) => e.kind)).toEqual(["posted", "chosen", "buyer_dropped"]);
    await buy(`/loads/${loadId}/cancel`).expect(200);
    expect((await arrangement(orderId, m.buyer.token)).load.status).toBe("cancelled");
    await buyerPosts(orderId, m.buyer.token, m.small.id).expect(201);
  });

  it("is only for the buyer's own order, and only their own load", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    const stranger = await person();
    await http().get(`/v1/buyer/orders/${orderId}/arrangement`).set(bearer(stranger.token)).expect(404);
    await buy(`/loads/${loadId}/cancel`, {}, stranger.token).expect(404);
    const suppliers = await post(m);
    await buy(`/loads/${suppliers.loadId}/cancel`).expect(404);
    expect((await buyerPosts(suppliers.orderId, m.buyer.token, m.small.id).expect(409)).body.code).toBe("OTHER_WAY");
  });

  it("stops when admins switch delivery off", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await buy(`/loads/${loadId}/cancel`).expect(200);
    await prisma.featureFlag.deleteMany();
    expect((await buyerPosts(orderId, m.buyer.token, m.small.id).expect(403)).body.code).toBe("FEATURE_OFF");
  });
});

describe("changing the way", () => {
  const change = (id: string, way: string, deliveryAddress?: string) => buy(`/orders/${id}/way`, { way, deliveryAddress });

  it("is free among what the supplier offers until they accept", async () => {
    await offerAll(m);
    const o = await order(m.yard.id, m.buyer.id, { status: "placed" });
    await change(o.id, "pickup").expect(204);
    expect(await orderRow(o.id)).toMatchObject({ way: "pickup", pickupAddress: "Korvon market, gate 3", pickupNote: "9 to 18" });
    expect((await change(o.id, "supplier").expect(204)).status).toBe(204);
    expect((await orderRow(o.id)).deliveryAddress).toBe("12 Lenin Street, flat 7");
    await prisma.supplier.update({ where: { id: m.yard.id }, data: { ways: ["supplier"] } });
    expect((await change(o.id, "pickup").expect(422)).body.code).toBe("WAY_NOT_OFFERED");
  });

  it("asks for an address when there was none", async () => {
    await offerAll(m);
    const o = await order(m.yard.id, m.buyer.id, { status: "placed", way: "pickup" });
    expect((await change(o.id, "buyer_driver").expect(422)).body.code).toBe("ADDRESS_REQUIRED");
    await change(o.id, "buyer_driver", "5 Rudaki").expect(204);
    expect((await orderRow(o.id)).deliveryAddress).toBe("5 Rudaki");
  });

  it("after accepting goes between choosing a driver and picking up, and ends the search", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await change(orderId, "pickup").expect(204);
    expect((await prisma.load.findUniqueOrThrow({ where: { id: loadId } })).status).toBe("cancelled");
    expect((await change(orderId, "supplier").expect(409)).body.code).toBe("WAY_LOCKED");
    await change(orderId, "buyer_driver").expect(204);
    const mine = await order(m.yard.id, m.buyer.id);
    expect((await change(mine.id, "pickup").expect(409)).body.code).toBe("WAY_LOCKED");
  });

  it("is locked while a driver has the order, and once it has left", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await ask(loadId, m.a.token).expect(200);
    await buyerChooses(orderId, loadId, m.buyer.token, "Driver A");
    expect((await change(orderId, "pickup").expect(409)).body.code).toBe("DRIVER_HAS_LOAD");
    const done = await order(m.yard.id, m.buyer.id, { way: "pickup" });
    await prisma.order.update({ where: { id: done.id }, data: { status: "delivered" } });
    expect((await change(done.id, "buyer_driver", "x street").expect(409)).body.code).toBe("WAY_LOCKED");
  });
});

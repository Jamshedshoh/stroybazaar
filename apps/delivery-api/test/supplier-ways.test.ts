import { prisma, type City } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { ask, assigned, bearer, buyerChooses, buyersLoad, handover, http, inHours, loadBody, market, offerAll, order, PLACE, post, sentPushes, supplier, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const as = (token: string) => ({
  get: (path: string) => http().get(`/v1${path}`).set(bearer(token)),
  patch: (path: string, body: object) => http().patch(`/v1${path}`).set(bearer(token)).send(body),
  put: (path: string, body: object) => http().put(`/v1${path}`).set(bearer(token)).send(body),
  post: (path: string, body: object = {}) => http().post(`/v1${path}`).set(bearer(token)).send(body),
  del: (path: string) => http().delete(`/v1${path}`).set(bearer(token)),
});
const staff = () => as(m.yard.staff.token);
const settings = (body: object) => staff().patch("/supplier/delivery-settings", body);
const orderRow = (id: string) => prisma.order.findUniqueOrThrow({ where: { id } });

describe("delivery settings", () => {
  it("start covered, with nothing else offered", async () => {
    expect((await staff().get("/supplier/delivery-settings").expect(200)).body).toEqual({
      covered: true, buyerDriver: false, pickup: false, pickups: [], cities: ["dushanbe"], driversOn: true, citiesWithoutWay: [],
    });
  });

  it("offer pickup and the buyer's driver once there is a pickup address", async () => {
    expect((await settings({ pickup: true }).expect(422)).body.code).toBe("PICKUP_ADDRESS_REQUIRED");
    const res = await settings({ pickup: true, buyerDriver: true, pickups: [PLACE] }).expect(200);
    expect(res.body).toMatchObject({ covered: true, buyerDriver: true, pickup: true, pickups: [PLACE] });
    expect((await prisma.supplier.findUniqueOrThrow({ where: { id: m.yard.id } })).ways).toEqual(["supplier", "buyer_driver", "pickup"]);
  });

  it("can say delivery isn't covered, when buyers have another way in every city", async () => {
    expect((await settings({ covered: false }).expect(422)).body.code).toBe("OTHER_WAY_REQUIRED");
    await prisma.supplier.update({ where: { id: m.yard.id }, data: { cities: ["dushanbe", "khujand"] } });
    const res = await settings({ covered: false, pickup: true, pickups: [PLACE] }).expect(422);
    expect(res.body).toMatchObject({ code: "PICKUP_ADDRESS_REQUIRED", details: { cities: ["khujand"] } });
    await settings({ covered: false, pickup: true, pickups: [PLACE, { ...PLACE, city: "khujand" }] }).expect(200);
    // The switch alone, as on the dashboard.
    expect((await settings({ covered: true }).expect(200)).body).toMatchObject({ covered: true, pickup: true });
    expect((await settings({ covered: false }).expect(200)).body).toMatchObject({ covered: false, pickup: true, citiesWithoutWay: [] });
  });

  it("don't count a driver nobody can choose as another way", async () => {
    await prisma.featureFlag.deleteMany();
    expect((await settings({ covered: false, buyerDriver: true, pickups: [PLACE] }).expect(422)).body.code).toBe("OTHER_WAY_REQUIRED");
  });

  it("name a city added later where nothing can be ordered", async () => {
    await settings({ covered: false, pickup: true, pickups: [PLACE] }).expect(200);
    await prisma.supplier.update({ where: { id: m.yard.id }, data: { cities: ["dushanbe", "isfara"] satisfies City[] } });
    expect((await staff().get("/supplier/delivery-settings")).body.citiesWithoutWay).toEqual(["isfara"]);
  });

  it("belong to the supplier's staff", async () => {
    await as(m.buyer.token).get("/supplier/delivery-settings").expect(403);
  });
});

const KARIM = { name: "Karim", phone: "+992 92 111 2233", vehicle: "Kamaz", plate: "7777 AB 01" };
const addDriver = async () => (await staff().post("/supplier/own-drivers", KARIM).expect(201)).body.id as string;

describe("own drivers", () => {
  it("are added, changed, listed and removed by their supplier only", async () => {
    const id = await addDriver();
    const other = as((await supplier("Other")).staff.token);
    await other.put(`/supplier/own-drivers/${id}`, KARIM).expect(404);
    await other.del(`/supplier/own-drivers/${id}`).expect(404);
    expect((await other.get("/supplier/own-drivers")).body).toEqual([]);
    await staff().put(`/supplier/own-drivers/${id}`, { ...KARIM, plate: "1111 AB 01" }).expect(200);
    expect((await staff().get("/supplier/own-drivers")).body).toEqual([{ id, ...KARIM, plate: "1111 AB 01" }]);
    await staff().post("/supplier/own-drivers", { ...KARIM, phone: "call me" }).expect(422);
    await staff().del(`/supplier/own-drivers/${id}`).expect(204);
  });

  it("are copied to the order they bring, whatever happens to them later", async () => {
    const id = await addDriver();
    const o = await order(m.yard.id, m.buyer.id);
    await staff().put(`/supplier/orders/${o.id}/own-driver`, { ownDriverId: id }).expect(204);
    await staff().del(`/supplier/own-drivers/${id}`).expect(204);
    expect((await orderRow(o.id)).ownDriver).toEqual(KARIM);
    await staff().put(`/supplier/orders/${o.id}/own-driver`, { ownDriverId: null }).expect(204);
    expect((await orderRow(o.id)).ownDriver).toBeNull();
  });

  it("take an open load off the board, but not one a driver has", async () => {
    const id = await addDriver();
    const open = await post(m);
    await staff().put(`/supplier/orders/${open.orderId}/own-driver`, { ownDriverId: id }).expect(204);
    expect((await prisma.load.findUniqueOrThrow({ where: { id: open.loadId } })).status).toBe("cancelled");
    const taken = await assigned(m);
    expect((await staff().put(`/supplier/orders/${taken.orderId}/own-driver`, { ownDriverId: id }).expect(409)).body.code).toBe("DRIVER_HAS_LOAD");
  });

  it("make way for a StroyBazaar driver", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    await staff().put(`/supplier/orders/${o.id}/own-driver`, { ownDriverId: await addDriver() }).expect(204);
    await staff().post(`/supplier/orders/${o.id}/loads`, loadBody(m.small.id)).expect(201);
    expect((await orderRow(o.id)).ownDriver).toBeNull();
  });

  it("aren't for orders the supplier doesn't bring, hasn't accepted, or has delivered", async () => {
    const id = await addDriver();
    for (const [way, status, code] of [["pickup", "confirmed", "OTHER_WAY"], ["buyer_driver", "confirmed", "OTHER_WAY"], ["supplier", "placed", "ORDER_NOT_CONFIRMED"]] as const) {
      const o = await order(m.yard.id, m.buyer.id, { way, status });
      expect((await staff().put(`/supplier/orders/${o.id}/own-driver`, { ownDriverId: id }).expect(409)).body.code).toBe(code);
    }
    const done = await order(m.yard.id, m.buyer.id);
    await prisma.order.update({ where: { id: done.id }, data: { status: "delivered" } });
    await staff().put(`/supplier/orders/${done.id}/own-driver`, { ownDriverId: id }).expect(409);
  });
});

describe("the details for a buyer who chooses the driver", () => {
  it("are saved, corrected and told to the buyer once", async () => {
    const o = await order(m.yard.id, m.buyer.id, { way: "buyer_driver" });
    await handover(o.id, m.yard.staff.token).expect(200);
    const res = await handover(o.id, m.yard.staff.token, { weightKg: 1200, note: "Ring first" }).expect(200);
    expect(res.body).toMatchObject({ weightKg: 1200, pickupArea: "Korvon", note: "Ring first" });
    expect(sentPushes.map((p) => [p.userId, p.data])).toEqual([[m.buyer.id, { type: "order", orderId: o.id }]]);
  });

  it("need the way to be the buyer's, a time to come, and agreement on cash", async () => {
    const send = async (o: { id: string }, more: object = {}) => (await handover(o.id, m.yard.staff.token, more)).body.code;
    expect(await send(await order(m.yard.id, m.buyer.id))).toBe("OTHER_WAY");
    expect(await send(await order(m.yard.id, m.buyer.id, { way: "buyer_driver", status: "placed" }))).toBe("ORDER_NOT_CONFIRMED");
    expect(await send(await order(m.yard.id, m.buyer.id, { way: "buyer_driver" }), { readyAt: inHours(-2) })).toBe("BAD_READY_TIME");
    const cash = await order(m.yard.id, m.buyer.id, { way: "buyer_driver", paymentMethod: "cod" });
    expect(await send(cash)).toBe("PAYMENT_NOT_AGREED");
    await handover(cash.id, m.yard.staff.token, { goodsPaymentAgreed: true }).expect(200);
    await handover(cash.id, (await supplier("Other")).staff.token).expect(404);
  });

  it("don't change while drivers are being asked", async () => {
    const { orderId } = await buyersLoad(m);
    expect((await handover(orderId, m.yard.staff.token, { weightKg: 1400 }).expect(409)).body.code).toBe("LOAD_EXISTS");
  });
});

describe("ready for pickup", () => {
  it("is told to the buyer once, for accepted pickup orders", async () => {
    const o = await order(m.yard.id, m.buyer.id, { way: "pickup" });
    await staff().post(`/supplier/orders/${o.id}/ready`).expect(204);
    await staff().post(`/supplier/orders/${o.id}/ready`).expect(204);
    expect((await orderRow(o.id)).pickupReadyAt).not.toBeNull();
    expect(sentPushes).toHaveLength(1);
    expect((await staff().post(`/supplier/orders/${(await order(m.yard.id, m.buyer.id)).id}/ready`).expect(409)).body.code).toBe("OTHER_WAY");
  });
});

describe("taking an order over", () => {
  it("takes the buyer's load off the board and makes it the supplier's to bring", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await staff().post(`/supplier/orders/${orderId}/take-over`).expect(204);
    expect((await orderRow(orderId)).way).toBe("supplier");
    expect((await prisma.load.findUniqueOrThrow({ where: { id: loadId } })).status).toBe("cancelled");
    expect(sentPushes.at(-1)).toMatchObject({ userId: m.buyer.id });
  });

  it("asks for an address when the buyer was going to pick it up", async () => {
    const o = await order(m.yard.id, m.buyer.id, { way: "pickup" });
    expect((await staff().post(`/supplier/orders/${o.id}/take-over`).expect(422)).body.code).toBe("ADDRESS_REQUIRED");
    await staff().post(`/supplier/orders/${o.id}/take-over`, { deliveryAddress: "5 Rudaki" }).expect(204);
    expect(await orderRow(o.id)).toMatchObject({ way: "supplier", deliveryAddress: "5 Rudaki", pickupReadyAt: null });
  });

  it("is refused once the buyer chose a driver, and before accepting", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await ask(loadId, m.a.token).expect(200);
    await buyerChooses(orderId, loadId, m.buyer.token, "Driver A");
    expect((await staff().post(`/supplier/orders/${orderId}/take-over`).expect(409)).body.code).toBe("DRIVER_HAS_LOAD");
    const placed = await order(m.yard.id, m.buyer.id, { way: "pickup", status: "placed" });
    await staff().post(`/supplier/orders/${placed.id}/take-over`, { deliveryAddress: "5 Rudaki" }).expect(409);
  });

  it("ends in one result when the buyer chooses at the same moment", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await ask(loadId, m.a.token).expect(200);
    const [chosen, taken] = await Promise.all([buyerChooses(orderId, loadId, m.buyer.token, "Driver A"), staff().post(`/supplier/orders/${orderId}/take-over`)]);
    expect([chosen.status, taken.status].filter((s) => s < 300)).toHaveLength(1);
    const [o, load] = [await orderRow(orderId), await prisma.load.findUniqueOrThrow({ where: { id: loadId } })];
    expect([o.way, load.status]).toEqual(taken.status < 300 ? ["supplier", "cancelled"] : ["buyer_driver", "assigned"]);
  });
});

describe("a buyer's load, for the supplier", () => {
  it("shows who comes, but isn't the supplier's to post, choose, drop or cancel", async () => {
    const { orderId, loadId } = await buyersLoad(m);
    await ask(loadId, m.a.token).expect(200);
    const requestId = (await prisma.loadRequest.findFirstOrThrow({ where: { loadId } })).id;
    for (const [path, body] of [["choose", { requestId }], ["drop", {}], ["cancel", {}]] as const) {
      expect((await staff().post(`/supplier/loads/${loadId}/${path}`, body).expect(409)).body.code).toBe("OTHER_WAY");
    }
    expect((await staff().get(`/supplier/deliveries?orderIds=${orderId}`)).body[0]).toMatchObject({ load: { arrangedBy: "buyer", asked: 1 }, candidates: [], handover: { weightKg: 1000 } });
    await buyerChooses(orderId, loadId, m.buyer.token, "Driver A");
    expect((await staff().get(`/supplier/orders/${orderId}/delivery`)).body.load.driver).toMatchObject({ name: "Driver A", phone: m.a.phone });
    await offerAll(m);
    const mine = await order(m.yard.id, m.buyer.id, { way: "buyer_driver" });
    expect((await staff().post(`/supplier/orders/${mine.id}/loads`, loadBody(m.small.id)).expect(409)).body.code).toBe("OTHER_WAY");
  });
});

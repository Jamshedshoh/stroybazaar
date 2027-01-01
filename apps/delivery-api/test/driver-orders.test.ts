import { prisma, type OrderStatus } from "@stroybazaar/db";
import { moveOrderByHand } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { answerPrice, as, eventsOf, failSms, market, order, orderRow, person, PLACE, sentPushes, sentSms, setPrice, supplier, type Market } from "./helpers";

let m: Market;
let karim: { id: string; phone: string; token: string };
let karimId: string;
const PHONE = "+992921112233";
const addDriver = async (phone = PHONE, token = m.yard.staff.token) =>
  (await as(token).post("/supplier/own-drivers", { name: "Karim", phone, vehicle: "Kamaz", plate: "7777", checked: true }).expect(201)).body.id as string;
const give = (orderId: string, ownDriverId: string | null, more: object = { pickup: { address: "Gate 3", note: "Ring" } }, token = m.yard.staff.token) =>
  as(token).put(`/supplier/orders/${orderId}/own-driver`, { ownDriverId, ...more });
const mine = (token = karim.token) => as(token).get("/driver/orders");
const one = (id: string, token = karim.token) => as(token).get(`/driver/orders/${id}`);
const tap = (id: string, step: "picked-up" | "delivered", token = karim.token) => as(token).post(`/driver/orders/${id}/${step}`);
const statusOf = async (id: string) => (await orderRow(id)).status;
beforeEach(async () => {
  m = await market();
  karim = await person({ phone: PHONE, name: "Karim" });
  karimId = await addDriver();
});
/** An order Karim was given. */
async function given(more: Parameters<typeof order>[2] = {}) {
  const { id } = await order(m.yard.id, m.buyer.id, more);
  await give(id, karimId).expect(204);
  return id;
}

describe("giving an order to a driver", () => {
  it("shows it to them, tells them and the buyer, once", async () => {
    const id = await given();
    await give(id, karimId).expect(204);
    expect(sentSms).toHaveLength(1);
    expect(sentSms[0]).toMatchObject({ phone: PHONE, userId: karim.id });
    expect(sentPushes).toHaveLength(1);
    expect((await one(id).expect(200)).body).toMatchObject({
      status: "confirmed", next: "picked-up", supplier: { name: "Yard", phones: ["+992 372 1"] }, pickup: { address: "Gate 3", note: "Ring" },
      deliveryAddress: "12 Lenin Street, flat 7", buyer: { name: "Buyer Name", phone: m.buyer.phone }, goods: [{ quantity: 50 }],
    });
    expect((await orderRow(id)).ownDriver).toEqual({ name: "Karim", phone: PHONE, vehicle: "Kamaz", plate: "7777" });
  });

  it("works for a driver without an account yet, and when the SMS fails", async () => {
    failSms(new Error("NO_PROVIDER"));
    const other = await addDriver("+992930000001");
    const { id } = await order(m.yard.id, m.buyer.id);
    await give(id, other).expect(204);
    expect(sentSms[0]).toMatchObject({ phone: "+992930000001" });
    expect((await one(id, (await person({ phone: "+992930000001" })).token).expect(200)).body.id).toBe(id);
  });

  it("uses the supplier's pickup address in the city, or asks for one", async () => {
    const { id } = await order(m.yard.id, m.buyer.id);
    expect((await give(id, karimId, {}).expect(422)).body.code).toBe("PICKUP_ADDRESS_REQUIRED");
    await as(m.yard.staff.token).patch("/supplier/delivery-settings", { pickups: [PLACE] }).expect(200);
    await give(id, karimId, {}).expect(204);
    expect((await one(id)).body.pickup).toEqual({ address: PLACE.address, note: PLACE.note });
  });

  it("waits for the buyer to accept the delivery price", async () => {
    const { id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" });
    await setPrice(id, 250, m.yard.staff.token).expect(204);
    expect((await give(id, karimId).expect(409)).body.code).toBe("PRICE_NOT_ACCEPTED");
    await answerPrice(id, "accept", { price: 250 }, m.buyer.token).expect(204);
    await give(id, karimId).expect(204);
  });

  it.each([["pickup", "confirmed", "OTHER_WAY"], ["supplier", "placed", "ORDER_NOT_CONFIRMED"], ["supplier", "out_for_delivery", "PICKED_UP"], ["supplier", "delivered", "ORDER_NOT_CONFIRMED"]] as const)(
    "is refused for %s, %s",
    async (way, status, code) => {
      const { id } = await order(m.yard.id, m.buyer.id, { way, status: status as OrderStatus });
      expect((await give(id, karimId).expect(409)).body.code).toBe(code);
    },
  );

  it("is for the supplier's own drivers and orders", async () => {
    const other = await supplier("Other");
    const { id } = await order(m.yard.id, m.buyer.id);
    await give(id, await addDriver(PHONE, other.staff.token)).expect(404);
    await give(id, karimId, undefined, other.staff.token).expect(404);
  });
});

describe("the driver's steps", () => {
  it("move the order, and go in order", async () => {
    const id = await given();
    expect((await tap(id, "delivered").expect(409)).body.code).toBe("ORDER_CHANGED");
    expect((await tap(id, "picked-up").expect(200)).body).toMatchObject({ status: "out_for_delivery", next: "delivered" });
    expect((await tap(id, "delivered").expect(200)).body).toMatchObject({ status: "delivered", next: null });
    expect(await orderRow(id)).toMatchObject({ status: "delivered", goodsPickedUpAt: expect.any(Date), goodsDeliveredAt: expect.any(Date) });
    expect(await eventsOf(id)).toEqual(["driver_named", "picked_up", "delivered"]);
  });

  it("happen once when the supplier taps at the same moment", async () => {
    for (let i = 0; i < 10; i++) {
      const id = await given();
      const results = await Promise.allSettled([tap(id, "picked-up").expect(200), moveOrderByHand(id, "confirmed", "out_for_delivery", m.yard.staff.id)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await eventsOf(id)).filter((kind) => kind === "picked_up")).toHaveLength(1);
    }
  });
});

describe("who sees an order", () => {
  it("is nobody whose number isn't proved", async () => {
    const id = await given();
    await prisma.user.update({ where: { id: karim.id }, data: { phoneVerifiedAt: null } });
    for (const res of [await mine(), await one(id), await tap(id, "picked-up")]) {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("PHONE_NOT_PROVED");
      expect(JSON.stringify(res.body)).not.toContain(id);
    }
    expect((await as(karim.token).get("/driver/me").expect(200)).body).toEqual({ phone: PHONE, proved: false, suppliers: [], oldLoads: false });
    expect(await statusOf(id)).toBe("confirmed");
  });

  it("is the driver of each supplier who has the number, and only for the orders given", async () => {
    const other = await supplier("Other");
    const theirs = await addDriver(PHONE, other.staff.token);
    const first = await given();
    const second = await order(other.id, m.buyer.id);
    await give(second.id, theirs, undefined, other.staff.token).expect(204);
    const third = await order(m.yard.id, m.buyer.id);
    expect((await mine().expect(200)).body.map((o: { id: string }) => o.id)).toEqual([first, second.id]);
    expect((await as(karim.token).get("/driver/me")).body.suppliers.map((s: { name: string }) => s.name)).toEqual(["Other", "Yard"]);
    await one(third.id).expect(404);
    const stranger = await person();
    expect((await mine(stranger.token).expect(200)).body).toEqual([]);
    await one(first, stranger.token).expect(404);
    await tap(first, "picked-up", stranger.token).expect(404);
  });

  it.each(["changes the number", "removes the driver"])("ends when the supplier %s, also on the way", async (how) => {
    const id = await given();
    await tap(id, "picked-up").expect(200);
    if (how === "removes the driver") await as(m.yard.staff.token).del(`/supplier/own-drivers/${karimId}`).expect(204);
    else await as(m.yard.staff.token).put(`/supplier/own-drivers/${karimId}`, { name: "Karim", phone: "+992930000002", vehicle: "Kamaz", plate: "7777" }).expect(200);
    await one(id).expect(404);
    await tap(id, "delivered").expect(404);
    expect((await mine()).body).toEqual([]);
    await moveOrderByHand(id, "out_for_delivery", "delivered", m.yard.staff.id);
    expect(await statusOf(id)).toBe("delivered");
    if (how === "changes the number") {
      expect((await orderRow(id)).ownDriver).toMatchObject({ phone: "+992930000002" });
      expect(sentSms.at(-1)).toMatchObject({ phone: "+992930000002" });
    }
  });

  it("moves to the new driver, and both are told", async () => {
    const id = await given();
    const other = await addDriver("+992930000003");
    await give(id, other).expect(204);
    await one(id).expect(404);
    expect(sentSms.slice(1).map((s) => [s.phone, /taken back/.test(s.text)])).toEqual(expect.arrayContaining([[PHONE, true], ["+992930000003", false]]));
    await give(id, null).expect(204);
    expect(await orderRow(id)).toMatchObject({ ownDriver: null, ownDriverId: null, driverPickup: null });
  });
});

describe("what the order says", () => {
  it("is to collect the final price in cash, and nothing on a bank transfer", async () => {
    const cash = await order(m.yard.id, m.buyer.id, { way: "supplier_priced", paymentMethod: "cod" });
    await setPrice(cash.id, 250, m.yard.staff.token);
    await answerPrice(cash.id, "accept", { price: 250 }, m.buyer.token);
    await give(cash.id, karimId).expect(204);
    expect((await one(cash.id)).body.collect).toBe(4150);
    expect((await one(await given({ paymentMethod: "cod" }))).body.collect).toBe(3900);
    expect((await one(await given())).body.collect).toBeNull();
  });

  it("hides addresses and phones a day after the delivery", async () => {
    const id = await given();
    await tap(id, "picked-up");
    await tap(id, "delivered");
    expect((await one(id)).body.buyer.phone).toBe(m.buyer.phone);
    await prisma.order.update({ where: { id }, data: { goodsDeliveredAt: new Date(Date.now() - 25 * 3_600_000) } });
    const json = JSON.stringify([(await one(id).expect(200)).body, (await mine()).body]);
    for (const secret of [m.buyer.phone, "+992 372", "Lenin", "Gate 3"]) expect(json).not.toContain(secret);
  });
});

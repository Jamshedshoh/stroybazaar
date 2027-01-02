import { prisma } from "@stroybazaar/db";
import { moveOrderByHand, orderTerms, receiveOrder } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { answerPrice, as, eventsOf, market, order, orderRow, person, PLACE, sentPushes, setPrice, supplier, type Market } from "./helpers";

let m: Market;
let id: string;
beforeEach(async () => {
  m = await market();
  ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
});
const staff = () => m.yard.staff.token;
const price = (amount: number) => setPrice(id, amount, staff());
const accept = (amount: number) => answerPrice(id, "accept", { price: amount }, m.buyer.token);
const decline = (amount: number, note?: string) => answerPrice(id, "decline", { price: amount, note }, m.buyer.token);
const terms = async () => orderTerms(await orderRow(id));
const codeOf = async (res: PromiseLike<{ body: { code: string } }>) => (await res).body.code;
const pushes = () => sentPushes.map((p) => p.text.split(".")[0]);

describe("the delivery price", () => {
  it("is added to the products, and the order can be sent once the buyer accepts it", async () => {
    expect(await terms()).toMatchObject({ finalTotal: 3900, delivery: { state: "needs_price", price: null }, canCancel: true });
    await price(250).expect(204);
    expect(await terms()).toMatchObject({ finalTotal: 4150, delivery: { state: "waiting_buyer", price: 250 } });
    await expect(moveOrderByHand(id, "confirmed", "out_for_delivery", m.yard.staff.id)).rejects.toMatchObject({ code: "ORDER_CHANGED" });
    await accept(250).expect(204);
    expect(await terms()).toMatchObject({ finalTotal: 4150, delivery: { state: "accepted", price: 250 }, canCancel: false });
    expect(Number((await orderRow(id)).total)).toBe(3900);
    await moveOrderByHand(id, "confirmed", "out_for_delivery", m.yard.staff.id);
    expect(await eventsOf(id)).toEqual(["priced", "price_accepted", "picked_up"]);
  });

  it("accepts an order that was only placed", async () => {
    ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced", status: "placed" }));
    await price(250).expect(204);
    expect((await orderRow(id)).status).toBe("confirmed");
  });

  it("can be 0 and have two decimals, within limits", async () => {
    for (const bad of [-1, 100_001, 1.005]) await price(bad).expect(422);
    await price(99.5).expect(204);
    await price(0).expect(204);
    expect(await terms()).toMatchObject({ finalTotal: 3900, delivery: { state: "waiting_buyer", price: 0 } });
    await accept(0).expect(204);
  });

  it("isn't accepted when the supplier has changed it since the buyer looked", async () => {
    await price(250);
    await price(300).expect(204);
    const res = await accept(250).expect(409);
    expect(res.body).toMatchObject({ code: "PRICE_CHANGED", details: { price: 300 } });
    expect((await terms()).delivery).toMatchObject({ state: "waiting_buyer", price: 300 });
    expect(pushes()).toEqual(["The supplier has given the final price of your order", "The supplier has changed the final price of your order"]);
    await price(300).expect(204);
    expect(sentPushes).toHaveLength(2);
  });

  it("is only ever accepted as the buyer saw it, whoever is first", async () => {
    for (let i = 0; i < 20; i++) {
      ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
      await price(250).expect(204);
      const [accepted, changed] = await Promise.all([accept(250), price(300)]);
      expect([accepted.status, changed.status].sort()).toEqual([204, 409]);
      const { state, price: now } = (await terms()).delivery!;
      expect([state, now]).toEqual(accepted.status === 204 ? ["accepted", 250] : ["waiting_buyer", 300]);
    }
  });

  it("can be declined with a note, and priced again", async () => {
    await price(250);
    await decline(250, "Too much").expect(204);
    expect((await terms()).delivery).toMatchObject({ state: "declined", declineNote: "Too much" });
    await price(200).expect(204);
    expect((await terms()).delivery).toMatchObject({ state: "waiting_buyer", price: 200, declineNote: null });
    await accept(200).expect(204);
    expect(await eventsOf(id)).toEqual(["priced", "price_declined", "priced", "price_accepted"]);
  });

  it("is fixed once accepted, and tapping twice changes nothing", async () => {
    await price(250);
    await accept(250).expect(204);
    await accept(250).expect(204);
    expect(await codeOf(price(200))).toBe("PRICE_ACCEPTED");
    expect(await codeOf(decline(250))).toBe("PRICE_ACCEPTED");
    expect(await eventsOf(id)).toEqual(["priced", "price_accepted"]);
  });

  it("needs to be there to be answered, and to be this kind of order", async () => {
    expect(await codeOf(accept(0))).toBe("NO_PRICE");
    ({ id } = await order(m.yard.id, m.buyer.id));
    expect(await codeOf(price(250))).toBe("OTHER_WAY");
    expect(await codeOf(accept(250))).toBe("OTHER_WAY");
  });

  it("must be accepted before the buyer confirms receipt", async () => {
    await price(250);
    await expect(receiveOrder(id, ["confirmed", "out_for_delivery", "delivered"], m.buyer.id)).rejects.toMatchObject({ code: "PRICE_NOT_ACCEPTED" });
    await accept(250);
    await receiveOrder(id, ["confirmed"], m.buyer.id);
    expect((await orderRow(id)).status).toBe("confirmed_receipt");
  });

  it("waits a day before it is overdue, for whoever must act", async () => {
    const o = await orderRow(id);
    const at = (hours: number) => new Date(o.createdAt.getTime() + hours * 3_600_000);
    expect(orderTerms(o, at(23)).delivery!.overdue).toBe(false);
    expect(orderTerms(o, at(25)).delivery!.overdue).toBe(true);
    expect(orderTerms({ ...o, deliveryPrice: null, deliveryDeclinedAt: at(24) }, at(25)).delivery!.overdue).toBe(false);
    expect(orderTerms({ ...o, status: "cancelled" }, at(99)).delivery!.overdue).toBe(false);
  });
});

describe("cancelling", () => {
  const cancel = (side: "supplier" | "buyer", body: object = {}) => as(side === "supplier" ? staff() : m.buyer.token).post(`/${side}/orders/${id}/cancel`, body);
  const at = {
    placed: async () => void (await prisma.order.update({ where: { id }, data: { status: "placed" } })),
    needs_price: async () => undefined,
    waiting_buyer: async () => void (await price(250)),
    declined: async () => {
      await price(250);
      await decline(250);
    },
  };

  it.each(Object.keys(at) as (keyof typeof at)[])("is for both sides while it is %s", async (state) => {
    await at[state]();
    expect((await cancel("supplier").expect(422)).body.code).toBeTruthy();
    await cancel("supplier", { reason: "No driver found" }).expect(204);
    expect(await terms()).toMatchObject({ canCancel: false, cancelled: { by: "supplier", reason: "No driver found" } });
    expect(pushes().at(-1)).toBe("The supplier has cancelled your order");
    ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
    await at[state]();
    await cancel("buyer").expect(204);
    expect((await terms()).cancelled).toMatchObject({ by: "buyer", reason: null });
    expect((await eventsOf(id)).at(-1)).toBe("cancelled");
  });

  it("isn't possible after accepting, twice, or for other orders", async () => {
    await price(250);
    await accept(250);
    expect(await codeOf(cancel("buyer"))).toBe("CANT_CANCEL");
    expect(await codeOf(cancel("supplier", { reason: "x" }))).toBe("CANT_CANCEL");
    for (const way of ["supplier", "pickup"] as const) {
      ({ id } = await order(m.yard.id, m.buyer.id, { way }));
      expect(await codeOf(cancel("buyer"))).toBe("CANT_CANCEL");
    }
    ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
    await cancel("buyer").expect(204);
    expect(await codeOf(cancel("buyer"))).toBe("CANT_CANCEL");
    expect(await codeOf(price(100))).toBe("ORDER_CHANGED");
    expect(await codeOf(accept(100))).toBe("ORDER_CHANGED");
  });

  it("and a price at the same moment leave one clear result", async () => {
    for (let i = 0; i < 10; i++) {
      ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
      const [cancelled, priced] = await Promise.all([cancel("buyer"), price(250)]);
      expect(cancelled.status).toBe(204);
      expect([204, 409]).toContain(priced.status);
      expect((await orderRow(id)).status).toBe("cancelled");
    }
  });
});

describe("another way instead", () => {
  const change = (way: string) => as(m.buyer.token).post(`/buyer/orders/${id}/way`, { way });
  beforeEach(async () => void (await as(staff()).patch("/supplier/delivery-settings", { covered: false, pickups: [PLACE] }).expect(200)));

  it("lets the buyer pick it up until they accept, without a delivery price", async () => {
    await price(250);
    await change("pickup").expect(204);
    expect(await terms()).toMatchObject({ finalTotal: 3900, delivery: null });
    expect(await orderRow(id)).toMatchObject({ way: "pickup", pickupAddress: PLACE.address, deliveryPrice: null });
    await change("supplier_priced").expect(204);
    expect((await terms()).delivery).toMatchObject({ state: "needs_price", price: null });
    await price(250);
    await accept(250);
    expect(await codeOf(change("pickup"))).toBe("WAY_LOCKED");
  });

  it("refuses what the supplier doesn't offer", async () => {
    await as(staff()).patch("/supplier/delivery-settings", { pickups: [] }).expect(200);
    expect(await codeOf(change("pickup"))).toBe("WAY_NOT_OFFERED");
    await change("buyer_driver").expect(422);
  });

  it("lets the supplier deliver it at their own cost until the buyer accepts", async () => {
    await price(250);
    await as(staff()).post(`/supplier/orders/${id}/take-over`).expect(204);
    expect(await terms()).toMatchObject({ finalTotal: 3900, delivery: null });
    ({ id } = await order(m.yard.id, m.buyer.id, { way: "supplier_priced" }));
    await price(250);
    await accept(250);
    expect(await codeOf(as(staff()).post(`/supplier/orders/${id}/take-over`))).toBe("PRICE_ACCEPTED");
  });
});

it("is nobody else's: strangers, other buyers and other suppliers find nothing", async () => {
  await price(250);
  const [stranger, other] = [await person(), (await supplier("Other")).staff];
  for (const { token } of [stranger, other, m.yard.staff]) {
    for (const path of ["delivery-price/accept", "delivery-price/decline", "cancel"]) await as(token).post(`/buyer/orders/${id}/${path}`, { price: 250 }).expect(404);
  }
  await as(other.token).put(`/supplier/orders/${id}/delivery-price`, { price: 1 }).expect(404);
  await as(other.token).post(`/supplier/orders/${id}/cancel`, { reason: "x" }).expect(404);
  await as(m.buyer.token).put(`/supplier/orders/${id}/delivery-price`, { price: 1 }).expect(403);
  expect((await terms()).delivery).toMatchObject({ state: "waiting_buyer", price: 250 });
});

describe("a new delivery address", () => {
  it("takes back the price given for the old one, and is written down", async () => {
    await as(staff()).patch("/supplier/delivery-settings", { covered: false }).expect(200);
    await price(250).expect(204);
    const move = (deliveryAddress: string) => as(m.buyer.token).post(`/buyer/orders/${id}/way`, { way: "supplier_priced", deliveryAddress }).expect(204);
    await move("12 Lenin Street, flat 7");
    expect(Number((await orderRow(id)).deliveryPrice)).toBe(250);
    await move("A village 40 km away");
    expect(await orderRow(id)).toMatchObject({ deliveryAddress: "A village 40 km away", deliveryPrice: null, deliveryPricedAt: null });
    expect((await eventsOf(id)).at(-1)).toBe("way_changed");
    await answerPrice(id, "accept", { price: 250 }, m.buyer.token).expect(409);
  });
});

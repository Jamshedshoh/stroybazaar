import { prisma } from "@stroybazaar/db";
import { stroyporter } from "@stroybazaar/delivery-db";
import { saveFeatureFlags } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { assigned, bearer, http, inHours, loadBody, market, order, person, post, sentSms, supplier, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const staff = () => bearer(m.yard.staff.token);
const send = (orderId: string, more: object = {}) => http().post(`/v1/supplier/orders/${orderId}/loads`).set(staff()).send(loadBody(m.small.id, more));
const delivery = (orderId: string) => http().get(`/v1/supplier/orders/${orderId}/delivery`).set(staff());

describe("what the supplier can order", () => {
  it("offers active sizes with a price in the order's city, smallest first", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    const res = await delivery(o.id).expect(200);
    expect(res.body.offers.map((x: { size: { id: string }; price: number }) => [x.size.id, x.price])).toEqual([[m.small.id, 150], [m.large.id, 400]]);
    const far = await order(m.yard.id, m.buyer.id, { city: "khujand" });
    expect((await delivery(far.id).expect(200)).body.offers).toEqual([]);
  });

  it("fills in the last pickup address", async () => {
    await post(m);
    const o = await order(m.yard.id, m.buyer.id);
    expect((await delivery(o.id)).body.lastPickup).toEqual({ address: "Korvon market, gate 3", area: "Korvon" });
  });

  it("hides another supplier's order", async () => {
    const other = await supplier("Other");
    const o = await order(other.id, m.buyer.id);
    await delivery(o.id).expect(404);
    await send(o.id).expect(404);
  });
});

describe("posting", () => {
  it("keeps the price it was posted at", async () => {
    const { orderId, loadId } = await post(m);
    await stroyporter.deliveryPrice.updateMany({ where: { sizeId: m.small.id }, data: { amount: 999 } });
    expect((await delivery(orderId)).body.load).toMatchObject({ id: loadId, status: "open", price: 150 });
  });

  it("is refused with the switch off", async () => {
    await saveFeatureFlags([{ key: "delivery", mode: "off", supplierIds: [] }], m.admin.id);
    const o = await order(m.yard.id, m.buyer.id);
    expect((await send(o.id).expect(403)).body.code).toBe("FEATURE_OFF");
  });

  it("needs an accepted order without a load", async () => {
    const placed = await order(m.yard.id, m.buyer.id, { status: "placed" });
    expect((await send(placed.id).expect(409)).body.code).toBe("ORDER_NOT_CONFIRMED");
    const { orderId } = await post(m);
    expect((await send(orderId).expect(409)).body.code).toBe("LOAD_EXISTS");
  });

  it("two people posting at once make one load", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    const codes = (await Promise.all([send(o.id), send(o.id)])).map((r) => r.status).sort();
    expect(codes).toEqual([201, 409]);
  });

  it("refuses a size not offered in the city and weight above the size", async () => {
    const far = await order(m.yard.id, m.buyer.id, { city: "khujand" });
    expect((await send(far.id).expect(422)).body.code).toBe("NOT_OFFERED");
    const o = await order(m.yard.id, m.buyer.id);
    expect((await send(o.id, { weightKg: 1501 }).expect(422)).body.code).toBe("TOO_HEAVY");
  });

  it("asks how the goods are paid on cash on delivery orders", async () => {
    const o = await order(m.yard.id, m.buyer.id, { paymentMethod: "cod" });
    expect((await send(o.id).expect(422)).body.code).toBe("PAYMENT_NOT_AGREED");
    await send(o.id, { goodsPaymentAgreed: true }).expect(201);
  });

  it("refuses blank addresses and a ready time in the past", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    await send(o.id, { pickupAddress: "   " }).expect(422);
    expect((await send(o.id, { readyAt: inHours(-1) }).expect(422)).body.code).toBe("BAD_READY_TIME");
    await send(o.id, { readyAt: "tomorrow" }).expect(422);
  });

  it("is for the supplier's staff", async () => {
    const o = await order(m.yard.id, m.buyer.id);
    const stranger = await person();
    await http().post(`/v1/supplier/orders/${o.id}/loads`).set(bearer(stranger.token)).send(loadBody(m.small.id)).expect(403);
  });
});

describe("waiting and cancelling", () => {
  it("reminds an hour after posting while nobody is chosen", async () => {
    const { orderId, loadId } = await post(m);
    expect((await delivery(orderId)).body.remindToChoose).toBe(false);
    await stroyporter.load.update({ where: { id: loadId }, data: { createdAt: new Date(Date.now() - 61 * 60_000) } });
    expect((await delivery(orderId)).body.remindToChoose).toBe(true);
  });

  it("cancels before pickup and tells the chosen driver", async () => {
    const { orderId, loadId } = await assigned(m);
    sentSms.length = 0;
    await http().post(`/v1/supplier/loads/${loadId}/cancel`).set(staff()).expect(200);
    expect(sentSms.map((s) => s.phone)).toEqual([m.a.phone]);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe("confirmed");
    await send(orderId).expect(201);
  });
});

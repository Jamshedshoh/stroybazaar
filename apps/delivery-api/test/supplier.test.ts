import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { as, market, order, orderRow, PLACE, sentPushes, supplier, type Market } from "./helpers";

let m: Market;
beforeEach(async () => {
  m = await market();
});
const staff = () => as(m.yard.staff.token);
const settings = (body: object) => staff().patch("/supplier/delivery-settings", body);

describe("supplier phone apps from before", () => {
  it("still get the fields they read, or their first screen stops working", async () => {
    await settings({ covered: false, pickups: [PLACE] }).expect(200);
    expect((await staff().get("/supplier/delivery-settings").expect(200)).body).toMatchObject({ pickup: true, buyerDriver: false, driversOn: false, citiesWithoutWay: [] });
  });
});

describe("delivery settings", () => {
  it("start covered, without a pickup address, with what delivery usually costs", async () => {
    await prisma.vehicleSize.create({ data: { name: {}, maxKg: 1, active: false, prices: { create: { city: "dushanbe", amount: 1 } } } });
    expect((await staff().get("/supplier/delivery-settings").expect(200)).body).toEqual({
      covered: true, pickups: [], cities: ["dushanbe"], citiesWithoutPickup: ["dushanbe"], ranges: [{ city: "dushanbe", min: 150, max: 400 }],
      pickup: false, buyerDriver: false, driversOn: false, citiesWithoutWay: [],
    });
  });

  it("switch covered on its own, and keep the addresses", async () => {
    await settings({ pickups: [PLACE] }).expect(200);
    expect((await settings({ covered: false }).expect(200)).body).toMatchObject({ covered: false, pickups: [PLACE], citiesWithoutPickup: [] });
    expect((await prisma.supplier.findUniqueOrThrow({ where: { id: m.yard.id } })).ways).toEqual(["supplier_priced"]);
    expect((await settings({ covered: true }).expect(200)).body).toMatchObject({ covered: true, pickups: [PLACE] });
  });

  it("belong to the supplier's staff", async () => {
    await as(m.buyer.token).get("/supplier/delivery-settings").expect(403);
  });
});

const KARIM = { name: "Karim", phone: "+992 92 111 2233", vehicle: "Kamaz", plate: "7777 AB 01" };
const SAVED = { ...KARIM, phone: "+992921112233" };

describe("own drivers", () => {
  const add = (more: object = {}) => staff().post("/supplier/own-drivers", { ...KARIM, checked: true, ...more });

  it("are added by a supplier who has checked them, with a number they can sign in with", async () => {
    await staff().post("/supplier/own-drivers", KARIM).expect(422);
    await add({ checked: false }).expect(422);
    expect((await add({ phone: "call me" }).expect(422)).body.code).toBe("BAD_PHONE");
    const { body } = await add().expect(201);
    expect(body).toEqual({ id: body.id, ...SAVED, phoneOk: true });
    expect((await add({ phone: "921112233" }).expect(201)).body.phone).toBe(SAVED.phone);
  });

  it("are changed, listed and removed by their supplier only", async () => {
    const { id } = (await add()).body;
    const other = as((await supplier("Other")).staff.token);
    await other.put(`/supplier/own-drivers/${id}`, KARIM).expect(404);
    await other.del(`/supplier/own-drivers/${id}`).expect(404);
    expect((await other.get("/supplier/own-drivers")).body).toEqual([]);
    await staff().put(`/supplier/own-drivers/${id}`, { ...KARIM, plate: "1111 AB 01" }).expect(200);
    expect((await staff().get("/supplier/own-drivers")).body).toEqual([{ id, ...SAVED, plate: "1111 AB 01", phoneOk: true }]);
    await staff().del(`/supplier/own-drivers/${id}`).expect(204);
  });

  it("from before with an unreadable number are pointed out", async () => {
    await prisma.ownDriver.create({ data: { ...KARIM, phone: "12345", supplierId: m.yard.id } });
    expect((await staff().get("/supplier/own-drivers")).body[0]).toMatchObject({ phone: "12345", phoneOk: false });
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
  it("asks for an address when the buyer was going to pick it up", async () => {
    const o = await order(m.yard.id, m.buyer.id, { way: "pickup" });
    expect((await staff().post(`/supplier/orders/${o.id}/take-over`).expect(422)).body.code).toBe("ADDRESS_REQUIRED");
    await staff().post(`/supplier/orders/${o.id}/take-over`, { deliveryAddress: "5 Rudaki" }).expect(204);
    expect(await orderRow(o.id)).toMatchObject({ way: "supplier", deliveryAddress: "5 Rudaki", pickupReadyAt: null });
    expect(sentPushes.at(-1)).toMatchObject({ userId: m.buyer.id });
  });

  it("is refused before accepting, and when the supplier delivers already", async () => {
    const placed = await order(m.yard.id, m.buyer.id, { way: "pickup", status: "placed" });
    expect((await staff().post(`/supplier/orders/${placed.id}/take-over`, { deliveryAddress: "5 Rudaki" }).expect(409)).body.code).toBe("ORDER_NOT_CONFIRMED");
    expect((await staff().post(`/supplier/orders/${(await order(m.yard.id, m.buyer.id)).id}/take-over`).expect(409)).body.code).toBe("OTHER_WAY");
  });
});

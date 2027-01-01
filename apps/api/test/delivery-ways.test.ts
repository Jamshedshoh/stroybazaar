import { prisma, type DeliveryWay } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, resetDatabase, seedMarketplace } from "./helpers";

const t = (en: string) => ({ en, ru: en, tj: en });
let m: Awaited<ReturnType<typeof seedMarketplace>>;
let supplierId: string;

beforeEach(async () => {
  await resetDatabase();
  m = await seedMarketplace();
  supplierId = m.supplierA.id;
  await prisma.supplier.update({ where: { id: supplierId }, data: { cities: ["khujand", "isfara"] } });
  await prisma.vehicleSize.create({ data: { name: t("Porter"), maxKg: 2000, position: 1, prices: { create: { city: "khujand", amount: 100 } } } });
  await prisma.vehicleSize.create({ data: { name: t("Off"), maxKg: 900, active: false, prices: { create: { city: "khujand", amount: 10 } } } });
});

const offer = async (covered: boolean, pickup = true) => {
  await prisma.supplier.update({ where: { id: supplierId }, data: { ways: [covered ? "supplier" : "supplier_priced"] } });
  if (pickup) await prisma.supplierPickup.create({ data: { supplierId, city: "khujand", address: "Yard 1", area: "", note: "9 to 18" } });
};
const place = (body: object = {}) =>
  http().post("/v1/orders").set(bearer(m.tokens.buyer)).send({ lines: [{ productId: m.cement.id, quantity: 2 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "12 Lenin Street", ...body });
const ways = async (city = "khujand") => (await http().get(`/v1/delivery-ways?supplierIds=${supplierId},nobody&city=${city}`).expect(200)).body;

describe("GET /delivery-ways", () => {
  it("offers the supplier's delivery, and pickup where there is an address", async () => {
    expect(await ways()).toEqual([{ supplierId, ways: ["supplier"], pickup: null, prices: [] }]);
    await offer(true);
    expect(await ways()).toEqual([{ supplierId, ways: ["supplier", "pickup"], pickup: { address: "Yard 1", note: "9 to 18" }, prices: [] }]);
    expect((await ways("isfara"))[0].ways).toEqual(["supplier"]);
  });

  it("shows what delivery usually costs when the supplier doesn't cover it", async () => {
    await offer(false);
    const [own] = await ways();
    expect(own.ways).toEqual(["supplier_priced", "pickup"]);
    expect(own.prices.map((p: { size: { name: { en: string } }; price: number }) => [p.size.name.en, p.price])).toEqual([["Porter", 100]]);
  });

  it("can be ordered without an address of the supplier's or any usual price", async () => {
    await offer(false, false);
    expect(await ways("isfara")).toEqual([{ supplierId, ways: ["supplier_priced"], pickup: null, prices: [] }]);
  });
});

describe("POST /orders with a way", () => {
  it("is the supplier's delivery when an app doesn't say", async () => {
    const res = await place().expect(201);
    expect(res.body).toMatchObject({ way: "supplier", pickup: null, ownDriver: null, deliveryAddress: "12 Lenin Street", delivery: null, finalTotal: res.body.total, canCancel: false });
  });

  it("waits for a price when delivery isn't covered", async () => {
    await offer(false, false);
    const res = await place({ way: "supplier_priced" }).expect(201);
    expect(res.body).toMatchObject({ status: "placed", finalTotal: res.body.total, delivery: { state: "needs_price", price: null, overdue: false }, canCancel: true, cancelled: null });
  });

  it("keeps the pickup address the buyer saw, and no delivery address", async () => {
    await offer(true);
    const res = await place({ way: "pickup", deliveryAddress: undefined }).expect(201);
    await prisma.supplierPickup.deleteMany();
    const again = await http().get(`/v1/orders/${res.body.id}`).set(bearer(m.tokens.buyer)).expect(200);
    expect(again.body).toMatchObject({ way: "pickup", deliveryAddress: "", pickup: { address: "Yard 1", note: "9 to 18", readyAt: null } });
  });

  it.each([true, false])("needs an address when the supplier brings it (covered: %s)", async (covered) => {
    await offer(covered);
    const res = await place({ way: covered ? "supplier" : "supplier_priced", deliveryAddress: "  " }).expect(422);
    expect(res.body.code).toBe("ADDRESS_REQUIRED");
  });

  it("refuses a way the supplier doesn't offer, also from an app that doesn't ask", async () => {
    await offer(false, false);
    for (const body of [{}, { way: "supplier" }, { way: "buyer_driver" }, { way: "pickup" }]) expect((await place(body).expect(422)).body.code).toBe("WAY_NOT_OFFERED");
    expect(await prisma.order.count()).toBe(0);
  });
});

describe("the supplier's steps by way (moderators and staff here)", () => {
  const orderOf = async (way: DeliveryWay) => {
    const { id: buyerId } = await prisma.user.findUniqueOrThrow({ where: { phone: "+992925550101" } });
    return prisma.order.create({ data: { buyerId, supplierId, total: 1, paymentMethod: "cod", status: "confirmed", city: "khujand", deliveryAddress: "", way } });
  };
  const move = (id: string, status: string) => http().patch(`/v1/orders/${id}`).set(bearer(m.tokens.supplierA)).send({ status });

  it("hands a pickup order over straight from accepted", async () => {
    const { id } = await orderOf("pickup");
    expect((await move(id, "out_for_delivery").expect(409)).body.code).toBe("INVALID_STATUS_TRANSITION");
    expect((await move(id, "delivered").expect(200)).body.status).toBe("delivered");
  });

  it("sends nothing and confirms no receipt before the buyer accepted the delivery price", async () => {
    const { id } = await orderOf("supplier_priced");
    await prisma.order.update({ where: { id }, data: { deliveryPrice: 5, deliveryPricedAt: new Date() } });
    const receipt = () => http().post(`/v1/orders/${id}/confirm-receipt`).set(bearer(m.tokens.buyer));
    expect((await move(id, "out_for_delivery").expect(409)).body.code).toBe("INVALID_STATUS_TRANSITION");
    expect((await receipt().expect(409)).body.code).toBe("PRICE_NOT_ACCEPTED");
    await prisma.order.update({ where: { id }, data: { deliveryAcceptedAt: new Date() } });
    expect((await move(id, "out_for_delivery").expect(200)).body).toMatchObject({ total: 1, finalTotal: 6 });
    await receipt().expect(200);
  });

  it("takes no steps or reviews on a cancelled order", async () => {
    const { id } = await orderOf("supplier_priced");
    await prisma.order.update({ where: { id }, data: { status: "cancelled", cancelledAt: new Date(), cancelledBy: "buyer" } });
    await move(id, "confirmed").expect(409);
    await http().post(`/v1/orders/${id}/confirm-receipt`).set(bearer(m.tokens.buyer)).expect(409);
    expect((await http().get(`/v1/orders/${id}`).set(bearer(m.tokens.buyer)).expect(200)).body).toMatchObject({ status: "cancelled", cancelled: { by: "buyer", reason: null }, canCancel: false });
  });
});

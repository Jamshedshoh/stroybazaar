import { prisma, type DeliveryWay } from "@stroybazaar/db";
import { saveFeatureFlags } from "@stroybazaar/server";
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

const offer = async (ways: DeliveryWay[], pickup = true, delivery = true) => {
  await prisma.supplier.update({ where: { id: supplierId }, data: { ways } });
  if (pickup) await prisma.supplierPickup.create({ data: { supplierId, city: "khujand", address: "Yard 1", area: "Bazaar", note: "9 to 18" } });
  await saveFeatureFlags([{ key: "delivery", mode: delivery ? "all" : "off", supplierIds: [] }], m.adminId);
};
const place = (body: object = {}) =>
  http().post("/v1/orders").set(bearer(m.tokens.buyer)).send({ lines: [{ productId: m.cement.id, quantity: 2 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "12 Lenin Street", ...body });
const ways = async (city = "khujand") => (await http().get(`/v1/delivery-ways?supplierIds=${supplierId},nobody&city=${city}`).expect(200)).body;

describe("GET /delivery-ways", () => {
  it("offers only the supplier's delivery until they set up more", async () => {
    expect(await ways()).toEqual([{ supplierId, ways: ["supplier"], pickup: null, prices: [] }]);
  });

  it("shows where to pick up and what a driver costs", async () => {
    await offer(["supplier", "buyer_driver", "pickup"]);
    const [own] = await ways();
    expect(own.ways).toEqual(["supplier", "buyer_driver", "pickup"]);
    expect(own.pickup).toEqual({ address: "Yard 1", note: "9 to 18" });
    expect(own.prices.map((p: { size: { name: { en: string } }; price: number }) => [p.size.name.en, p.price])).toEqual([["Porter", 100]]);
  });

  it("needs a pickup address in that city for the buyer's own ways", async () => {
    await offer(["supplier", "buyer_driver", "pickup"]);
    expect((await ways("isfara"))[0].ways).toEqual(["supplier"]);
  });

  it("offers no driver without the Delivery switch or a price in the city, but still pickup", async () => {
    await offer(["buyer_driver", "pickup"], true, false);
    expect((await ways())[0].ways).toEqual(["pickup"]);
    await saveFeatureFlags([{ key: "delivery", mode: "all", supplierIds: [] }], m.adminId);
    await prisma.deliveryPrice.deleteMany();
    expect((await ways())[0].ways).toEqual(["pickup"]);
  });

  it("offers nothing when delivery isn't covered and nothing else is set up", async () => {
    await offer(["pickup"], false);
    expect((await ways())[0].ways).toEqual([]);
  });
});

describe("POST /orders with a way", () => {
  it("is the supplier's delivery when an app doesn't say", async () => {
    const res = await place().expect(201);
    expect(res.body).toMatchObject({ way: "supplier", pickup: null, ownDriver: null, deliveryAddress: "12 Lenin Street" });
  });

  it("keeps the pickup address the buyer saw, and no delivery address", async () => {
    await offer(["supplier", "pickup"]);
    const res = await place({ way: "pickup", deliveryAddress: undefined }).expect(201);
    await prisma.supplierPickup.deleteMany();
    const again = await http().get(`/v1/orders/${res.body.id}`).set(bearer(m.tokens.buyer)).expect(200);
    expect(again.body).toMatchObject({ way: "pickup", deliveryAddress: "", pickup: { address: "Yard 1", note: "9 to 18", readyAt: null } });
  });

  it.each(["supplier", "buyer_driver"])("needs an address for %s", async (way) => {
    await offer(["supplier", "buyer_driver"]);
    const res = await place({ way, deliveryAddress: "  " }).expect(422);
    expect(res.body.code).toBe("ADDRESS_REQUIRED");
  });

  it("refuses a way the supplier doesn't offer, also from an app that doesn't ask", async () => {
    await offer(["pickup"]);
    for (const body of [{}, { way: "supplier" }, { way: "buyer_driver" }]) expect((await place(body).expect(422)).body.code).toBe("WAY_NOT_OFFERED");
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

  it("leaves an order whose driver the buyer chooses to that driver", async () => {
    const { id } = await orderOf("buyer_driver");
    expect((await move(id, "out_for_delivery").expect(409)).body.code).toBe("INVALID_STATUS_TRANSITION");
  });
});

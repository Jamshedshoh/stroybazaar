import { prisma } from "@stroybazaar/db";
import { activeDeals, addDays, saveFeatureFlags, tajikToday } from "@stroybazaar/server";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;
const today = tajikToday();

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
  await saveFeatureFlags(
    [
      { key: "campaigns", mode: "all", supplierIds: [] },
      { key: "deal.percent", mode: "all", supplierIds: [] },
      { key: "deal.fixedPrice", mode: "all", supplierIds: [] },
    ],
    world.adminId,
  );
});

/** A 15% campaign on supplier A's cement. */
function campaign(overrides: { status: "pending" | "approved"; startsOn?: string; endsOn?: string }) {
  return prisma.campaign.create({
    data: {
      supplierId: world.supplierA.id,
      title: { en: "Winter sale", ru: "Зимняя распродажа", tj: "Фурӯши зимистона" },
      kind: "percent",
      percent: 15,
      status: overrides.status,
      startsOn: new Date(`${overrides.startsOn ?? today}T00:00:00Z`),
      endsOn: new Date(`${overrides.endsOn ?? today}T00:00:00Z`),
      products: { create: [{ productId: world.cement.id }] },
    },
  });
}

function placeOrder(body: { quantity: number; expectedTotal?: number }) {
  return http()
    .post("/v1/orders")
    .set(bearer(world.tokens.buyer))
    .send({
      lines: [{ productId: world.cement.id, quantity: body.quantity }],
      paymentMethod: "cod",
      city: "khujand",
      deliveryAddress: "12 Lenin Street",
      ...(body.expectedTotal !== undefined && { expectedTotal: body.expectedTotal }),
    });
}

describe("deals", () => {
  it("product payloads carry a running deal; pending, scheduled, ended and paused deals don't show", async () => {
    const shown = async () => (await http().get(`/v1/products/${world.cement.id}`).expect(200)).body;
    await campaign({ status: "pending" });
    expect((await shown()).deal).toBeNull();
    await campaign({ status: "approved", startsOn: addDays(today, 5), endsOn: addDays(today, 6) });
    expect((await shown()).deal).toBeNull();
    await campaign({ status: "approved", startsOn: addDays(today, -5), endsOn: addDays(today, -1) });
    expect((await shown()).deal).toBeNull();
    const running = await campaign({ status: "approved", startsOn: today, endsOn: addDays(today, 3) });
    expect(await shown()).toMatchObject({
      price: 78,
      dealPrice: 66.3,
      deal: { campaignId: running.id, kind: "percent", percent: 15, salePrice: null, endsOn: addDays(today, 3), title: { en: "Winter sale" } },
    });
    const listed = await http().get("/v1/products").query({ city: "khujand" }).expect(200);
    expect(listed.body.find((p: { id: string }) => p.id === world.cement.id)).toMatchObject({ dealPrice: 66.3 });
    expect((await http().get(`/v1/products/${world.rebar.id}`).expect(200)).body).toMatchObject({ deal: null, dealPrice: null });

    await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], world.adminId);
    expect((await shown()).deal).toBeNull();
    await saveFeatureFlags([{ key: "deal.percent", mode: "all", supplierIds: [] }], world.adminId);
    await prisma.supplier.update({ where: { id: world.supplierA.id }, data: { status: "suspended" } });
    expect((await activeDeals([world.cement.id], today)).size).toBe(0);
  });

  it("counts a campaign on its first and last day only", async () => {
    const c = await campaign({ status: "approved", startsOn: "2026-02-01", endsOn: "2026-02-14" });
    for (const [day, on] of [
      ["2026-01-31", false],
      ["2026-02-01", true],
      ["2026-02-14", true],
      ["2026-02-15", false],
    ] as const) {
      expect((await activeDeals([world.cement.id], day)).get(world.cement.id)?.campaignId === c.id, day).toBe(on);
    }
  });

  it("cart pricing and the order agree, line by line", async () => {
    await campaign({ status: "approved", startsOn: today, endsOn: today });
    const priced = await http()
      .post("/v1/cart/price")
      .send({ lines: [{ productId: world.cement.id, quantity: 150 }, { productId: "gone", quantity: 1 }] })
      .expect(200);
    expect(priced.body).toMatchObject({
      unavailable: ["gone"],
      suppliers: [{ supplierId: world.supplierA.id, total: 9180, saved: 1620, lines: [{ productId: world.cement.id, quantity: 150, regularUnitPrice: 72, unitPrice: 61.2 }] }],
    });
    const order = await placeOrder({ quantity: 150, expectedTotal: 9180 }).expect(201);
    expect(order.body).toMatchObject({ total: 9180, lines: [{ regularUnitPrice: 72, unitPrice: 61.2, campaignId: expect.any(String) }] });
  });

  it("refuses an order whose shown total no longer holds, and keeps today's behaviour without one", async () => {
    await campaign({ status: "approved", startsOn: today, endsOn: today });
    await saveFeatureFlags([{ key: "deal.percent", mode: "off", supplierIds: [] }], world.adminId);
    const refused = await placeOrder({ quantity: 150, expectedTotal: 9180 }).expect(409);
    expect(refused.body).toMatchObject({ code: "PRICES_CHANGED", details: { total: 10800 } });
    expect(refused.body.details.lines).toEqual([expect.objectContaining({ productId: world.cement.id, unitPrice: 72 })]);
    expect((await placeOrder({ quantity: 150 }).expect(201)).body.total).toBe(10800);
  });

  it("a campaign page shows a running campaign's products; any other campaign is not found", async () => {
    const running = await campaign({ status: "approved", startsOn: today, endsOn: today });
    const page = await http().get(`/v1/campaigns/${running.id}`).expect(200);
    expect(page.body).toMatchObject({
      id: running.id,
      kind: "percent",
      percent: 15,
      supplier: { id: world.supplierA.id, name: "Cement Yard" },
      products: [{ id: world.cement.id, dealPrice: 66.3 }],
    });
    const pending = await campaign({ status: "pending", startsOn: addDays(today, 1), endsOn: addDays(today, 1) });
    await http().get(`/v1/campaigns/${pending.id}`).expect(404);
    await http().get("/v1/campaigns/nope").expect(404);
  });
});

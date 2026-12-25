import { beforeEach, describe, expect, it } from "vitest";
import { seedCatalog } from "./catalog-helpers";
import { bearer, http, nextWeek, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
  await seedCatalog();
});

const t = (en: string) => ({ en, ru: en, tj: en });
const product = {
  productTypeId: "hex-bolt",
  unitId: "piece",
  specs: { material: "steel", thickness: 10 },
  name: t("Rebar 10 mm"),
  unit: t("ton"),
  attributes: t("10 mm"),
  price: 9900,
  stock: 12,
  wholesaleTiers: [],
};
const quote = { total: 34000, deliveryDays: 2, note: t("Delivery included") };

describe("staff of several suppliers in the api", () => {
  const ab = () => bearer(world.tokens.supplierAB);

  it("lists every supplier on /me", async () => {
    const me = await http().get("/v1/me").set(ab()).expect(200);
    expect(me.body.supplierIds).toEqual([world.supplierA.id, world.supplierB.id]);
  });

  it("must say which supplier a product is for", async () => {
    const missing = await http().post("/v1/products").set(ab()).send(product).expect(422);
    expect(missing.body.code).toBe("SUPPLIER_REQUIRED");
    for (const supplierId of [world.pending.id, "nope"]) {
      const notTheirs = await http().post("/v1/products").set(ab()).send({ ...product, supplierId }).expect(403);
      expect(notTheirs.body.code).toBe("NOT_STAFF_OF_SUPPLIER");
    }
    const created = await http().post("/v1/products").set(ab()).send({ ...product, supplierId: world.supplierB.id }).expect(201);
    expect(created.body.supplierId).toBe(world.supplierB.id);

    // Products of either supplier can be edited without naming it.
    await http().patch(`/v1/products/${world.cement.id}`).set(ab()).send({ price: 80 }).expect(200);
    await http().patch(`/v1/products/${world.rebar.id}`).set(ab()).send({ price: 9700 }).expect(200);

    expect((await http().get("/v1/me/products").set(ab()).expect(422)).body.code).toBe("SUPPLIER_REQUIRED");
    const mine = await http().get(`/v1/me/products?supplierId=${world.supplierB.id}`).set(ab()).expect(200);
    expect(mine.body.map((p: { id: string }) => p.id).sort()).toEqual([created.body.id, world.rebar.id].sort());
    await http().get(`/v1/me/products?supplierId=${world.pending.id}`).set(ab()).expect(403);
  });

  it("quotes as the supplier it names", async () => {
    const rfq = await http()
      .post("/v1/rfqs")
      .set(bearer(world.tokens.buyer))
      .send({ items: [{ productId: world.cement.id, quantity: 200 }], city: "khujand", deliveryLocation: "Site X", neededBy: nextWeek() })
      .expect(201);
    const url = `/v1/rfqs/${rfq.body.id}/quotes`;
    expect((await http().post(url).set(ab()).send(quote).expect(422)).body.code).toBe("SUPPLIER_REQUIRED");
    const asB = await http().post(url).set(ab()).send({ ...quote, supplierId: world.supplierB.id }).expect(201);
    expect(asB.body.supplierId).toBe(world.supplierB.id);
    // One-supplier staff still need nothing extra.
    await http().post(url).set(bearer(world.tokens.supplierA)).send(quote).expect(201);
  });

  it("moves orders of either supplier along and still buys as themselves", async () => {
    const order = async (productId: string) =>
      (
        await http()
          .post("/v1/orders")
          .set(bearer(world.tokens.buyer))
          .send({ lines: [{ productId, quantity: 1, unitPrice: 1 }], paymentMethod: "cod", city: "khujand", deliveryAddress: "X" })
          .expect(201)
      ).body as { id: string };
    for (const o of [await order(world.cement.id), await order(world.rebar.id)]) {
      await http().patch(`/v1/orders/${o.id}`).set(ab()).send({ status: "confirmed" }).expect(200);
    }
    expect((await http().get("/v1/orders").set(ab()).expect(200)).body).toEqual([]);
  });

  it("can't review either of their suppliers", async () => {
    for (const supplierId of [world.supplierA.id, world.supplierB.id]) {
      const res = await http().post("/v1/reviews").set(ab()).send({ supplierId, rating: 5, comment: "Great" }).expect(403);
      expect(res.body.code).toBe("OWN_SUPPLIER");
    }
  });
});

describe("the legacy api product writes", () => {
  it("the legacy api POST /products applies the same checks", async () => {
    const b = () => bearer(world.tokens.supplierB);
    const missing = await http().post("/v1/products").set(b()).send({ ...product, productTypeId: undefined }).expect(422);
    expect(missing.body.code).toBe("PRODUCT_TYPE_REQUIRED");
    const invalid = await http().post("/v1/products").set(b()).send({ ...product, specs: { material: "gold" } }).expect(422);
    expect(invalid.body).toMatchObject({ code: "INVALID_SPECS", details: { problems: [{ label: "material", code: "UNKNOWN_VALUE" }] } });

    const draft = await http().post("/v1/products").set(b()).send({ ...product, specs: { material: "steel" } }).expect(201);
    expect(draft.body).toMatchObject({ productTypeId: "hex-bolt", unitId: "piece", unit: expect.objectContaining({ en: "Piece" }) });
    const refused = await http().patch(`/v1/products/${draft.body.id}`).set(b()).send({ active: true }).expect(422);
    expect(refused.body).toMatchObject({ code: "INCOMPLETE", details: { missing: ["thickness"] } });
    const mine = await http().get(`/v1/me/products`).set(b()).expect(200);
    expect(mine.body.find((p: { id: string }) => p.id === draft.body.id)).toMatchObject({ active: false, incomplete: true });

    // The old rebar product has no type: a price change still saves.
    await http().patch(`/v1/products/${world.rebar.id}`).set(b()).send({ price: 9500, active: true }).expect(200);
  });
});

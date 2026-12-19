import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { bearer, http, nextWeek, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
});

const ids = (body: { id: string }[]) => body.map((x) => x.id).sort();

describe("catalog by city", () => {
  it("lists only suppliers serving the city", async () => {
    const dushanbe = await http().get("/v1/suppliers?city=dushanbe").expect(200);
    expect(ids(dushanbe.body)).toEqual([world.supplierB.id]);
    const khujand = await http().get("/v1/suppliers?city=khujand").expect(200);
    expect(ids(khujand.body)).toEqual(ids([world.supplierA, world.supplierB, world.pending]));
    const khorog = await http().get("/v1/suppliers?city=khorog").expect(200);
    expect(khorog.body).toEqual([]);
  });

  it("lists only products of suppliers serving the city", async () => {
    const res = await http().get("/v1/products?city=dushanbe").expect(200);
    expect(ids(res.body)).toEqual([world.rebar.id]);
  });

  it("lists everything without a city", async () => {
    const res = await http().get("/v1/products").expect(200);
    expect(ids(res.body)).toEqual(ids([world.cement, world.rebar]));
  });

  it("rejects an unknown city", async () => {
    await http().get("/v1/products?city=moscow").expect(422);
    await http().get("/v1/suppliers?city=moscow").expect(422);
  });

  it("opens supplier and product pages outside the city", async () => {
    const supplier = await http().get(`/v1/suppliers/${world.supplierA.id}`).expect(200);
    expect(supplier.body.cities).toEqual(["khujand"]);
    await http().get(`/v1/products/${world.cement.id}`).expect(200);
  });
});

describe("quote requests and orders by city", () => {
  const order = (city: string) => ({
    lines: [{ productId: world.cement.id, quantity: 1 }],
    paymentMethod: "cod",
    city,
    deliveryAddress: "12 Rudaki Avenue",
  });

  async function postRfq(city: string) {
    const res = await http()
      .post("/v1/rfqs")
      .set(bearer(world.tokens.buyer))
      .send({ items: [{ productId: world.cement.id, quantity: 200 }], city, deliveryLocation: "Site X", neededBy: nextWeek() })
      .expect(201);
    return res.body as { id: string; city: string };
  }

  const note = { en: "Delivery included", ru: "С доставкой", tj: "Бо интиқол" };

  it("refuses an order from a supplier outside the city", async () => {
    const refused = await http().post("/v1/orders").set(bearer(world.tokens.buyer)).send(order("dushanbe")).expect(422);
    expect(refused.body.code).toBe("SUPPLIER_NOT_IN_CITY");
    const placed = await http().post("/v1/orders").set(bearer(world.tokens.buyer)).send(order("khujand")).expect(201);
    expect(placed.body.city).toBe("khujand");
  });

  it("stores the city on a quote request", async () => {
    expect((await postRfq("dushanbe")).city).toBe("dushanbe");
  });

  it("refuses to award a quote after its supplier left the city", async () => {
    const rfq = await postRfq("khujand");
    const quote = await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(world.tokens.supplierA))
      .send({ total: 15000, deliveryDays: 2, note })
      .expect(201);
    expect(quote.body.available).toBe(true);

    await prisma.supplier.update({ where: { id: world.supplierA.id }, data: { cities: ["dushanbe"] } });

    const seen = await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(world.tokens.buyer)).expect(200);
    expect(seen.body.quotes).toMatchObject([{ id: quote.body.id, available: false }]);
    const award = await http()
      .post(`/v1/rfqs/${rfq.id}/award`)
      .set(bearer(world.tokens.buyer))
      .send({ quoteId: quote.body.id })
      .expect(422);
    expect(award.body.code).toBe("SUPPLIER_NOT_IN_CITY");
  });

  it("hides quote requests from other cities from supplier staff", async () => {
    const rfq = await postRfq("kulob");
    await http().get(`/v1/rfqs/${rfq.id}`).set(bearer(world.tokens.supplierA)).expect(404);
    await http()
      .post(`/v1/rfqs/${rfq.id}/quotes`)
      .set(bearer(world.tokens.supplierA))
      .send({ total: 15000, deliveryDays: 2, note })
      .expect(404);
  });

  it("simulates quotes only from suppliers serving the city", async () => {
    const rfq = await postRfq("dushanbe");
    const res = await http().post(`/v1/rfqs/${rfq.id}/quotes/simulate`).set(bearer(world.tokens.buyer)).expect(200);
    expect(res.body.quotes.map((q: { supplierId: string }) => q.supplierId)).toEqual([world.supplierB.id]);
  });
});

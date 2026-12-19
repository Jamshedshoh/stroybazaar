import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedMarketplace } from "./helpers";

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

import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { http, resetDatabase, seedMarketplace } from "./helpers";

let world: Awaited<ReturnType<typeof seedMarketplace>>;

beforeEach(async () => {
  await resetDatabase();
  world = await seedMarketplace();
});

const suggest = async (search: string, city = "khujand", query = {}) =>
  (await http().get("/v1/catalog/product-suggestions").query({ search, city, ...query }).expect(200)).body as { id: string }[];

describe("product suggestions", () => {
  it("finds a product despite a typo, with its supplier and unit", async () => {
    const found = await suggest("portlnad");
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      id: world.cement.id,
      name: { en: "Portland cement M400" },
      supplierName: "Cement Yard",
      unit: { en: expect.stringMatching(/bag/i) },
      category: { en: expect.any(String) },
    });
  });

  it("offers only listed products of suppliers delivering to the city", async () => {
    expect((await suggest("rebar", "dushanbe")).map((p) => p.id)).toEqual([world.rebar.id]);
    expect(await suggest("rebar", "kulob")).toEqual([]);
    await prisma.product.update({ where: { id: world.rebar.id }, data: { active: false } });
    expect(await suggest("rebar")).toEqual([]);
    await prisma.supplier.update({ where: { id: world.supplierA.id }, data: { status: "suspended" } });
    expect(await suggest("portland")).toEqual([]);
  });

  it("finds a product by a number spec", async () => {
    const field = await prisma.subgroupLabel.findFirstOrThrow({ where: { labelId: "thickness", shownOnPage: true } });
    const product = await prisma.product.create({
      data: { supplierId: world.supplierA.id, subgroupId: field.subgroupId, unitId: "bag", specs: { thickness: 8 }, name: { en: "Oak floor", ru: "", tj: "" }, attributes: { en: "", ru: "", tj: "" }, price: 1, stock: 1 },
    });
    expect((await suggest("oak 8mm")).map((p) => p.id)).toEqual([product.id]);
    expect(await suggest("oak 9mm")).toEqual([]);
  });

  it("respects the limit and refuses an empty search", async () => {
    await prisma.product.create({
      data: { supplierId: world.supplierB.id, subgroupId: "other-building", classNote: "x", unitId: "t", name: { en: "Rebar 14 mm", ru: "", tj: "" }, attributes: { en: "", ru: "", tj: "" }, price: 1, stock: 1 },
    });
    expect(await suggest("rebar")).toHaveLength(2);
    expect(await suggest("rebar", "khujand", { limit: 1 })).toHaveLength(1);
    const empty = await http().get("/v1/catalog/product-suggestions").query({ search: " ", city: "khujand" });
    const sameRule = await http().get("/v1/catalog/subgroups").query({ search: " " });
    expect(empty.status).toBe(sameRule.status);
    expect(empty.status).toBeGreaterThanOrEqual(400);
  });
});

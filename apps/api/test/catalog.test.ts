import { prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { seedCatalogProducts } from "./catalog-helpers";
import { http, resetDatabase } from "./helpers";

let seeded: Awaited<ReturnType<typeof seedCatalogProducts>>;
beforeEach(async () => {
  await resetDatabase();
  seeded = await seedCatalogProducts();
});

const ids = (list: { id: string }[]) => list.map((item) => item.id);
const names = (list: { name: { en: string } }[]) => list.map((item) => item.name.en);
const pairs = (list: { id: string; count: number }[]) => list.map((item) => [item.id, item.count]);
/** The admin switch off: branches with nothing listed in the buyer's city are hidden. */
const hideEmptyBranches = () => prisma.catalogSettings.create({ data: { showEmptyBranches: false } });

describe("catalog tree", () => {
  it("GET /catalog/nodes lists departments; GET /catalog/nodes/{id} returns path without pass-through levels and children with counts", async () => {
    const roots = await http().get("/v1/catalog/nodes").expect(200);
    expect(ids(roots.body)).toEqual(["home", "industrial"]);
    expect(roots.body[0]).toMatchObject({ level: "department", icon: { kind: "builtin", name: "house" }, count: 5, linkToId: null });

    const cement = await http().get("/v1/catalog/nodes/cement").expect(200);
    expect(ids(cement.body.path)).toEqual(["home", "building", "cement"]);
    // cement-all is a pass-through level: its product types show directly.
    expect(cement.body.children).toEqual([
      { id: "portland-cement", level: "productType", name: expect.objectContaining({ en: "Portland cement" }), icon: { kind: "builtin", name: "layers" }, count: 2, linkToId: null },
    ]);

    const type = await http().get("/v1/catalog/nodes/portland-cement").expect(200);
    expect(ids(type.body.path)).toEqual(["home", "building", "cement", "portland-cement"]);
    expect(type.body.node).toMatchObject({ id: "portland-cement", count: 2 });

    await http().get("/v1/catalog/nodes/nowhere").expect(404);
  });

  it("with the switch off, buyers don't see hidden or empty branches, and counts follow ?city", async () => {
    await hideEmptyBranches();
    // floors-other (only a fallback type, no products) is empty.
    expect(ids((await http().get("/v1/catalog/nodes/floors").expect(200)).body.children)).toEqual(["tiles"]);
    const khujand = await http().get("/v1/catalog/nodes/home?city=khujand").expect(200);
    expect(khujand.body.children.map((c: { id: string; count: number }) => [c.id, c.count])).toEqual([
      ["building", 1],
      ["floors", 1],
    ]);

    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { hidden: true } });
    expect(ids((await http().get("/v1/catalog/nodes/home").expect(200)).body.children)).toEqual(["building"]);
    await http().get("/v1/catalog/nodes/tiles").expect(404);
    // A node under a hidden one is hidden too.
    await http().get("/v1/catalog/nodes/porcelain-floor-tile").expect(404);
  });

  it("a shortcut child takes its target's count", async () => {
    const hardware = await http().get("/v1/catalog/nodes/hardware").expect(200);
    expect(hardware.body.children.map((c: { id: string; count: number; linkToId: string | null }) => [c.id, c.count, c.linkToId])).toEqual([
      ["shortcut-cement", 2, "cement"],
      ["bolts", 2, null],
    ]);
    // In Khujand there are no bolts, but the shortcut keeps Hardware reachable.
    const khujand = await http().get("/v1/catalog/nodes/industrial?city=khujand").expect(200);
    expect(khujand.body.children.map((c: { id: string; count: number }) => [c.id, c.count])).toEqual([["hardware", 1]]);
  });

  it("a node without an icon inherits the nearest ancestor's; a media icon serializes as an image url", async () => {
    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { icon: "media:65a1b2c3d4e5f60718293a4b" } });
    const floors = await http().get("/v1/catalog/nodes/floors").expect(200);
    expect(floors.body.children[0].icon).toEqual({ kind: "image", url: expect.stringMatching(/\/files\/65a1b2c3d4e5f60718293a4b$/) });
    const tiles = await http().get("/v1/catalog/nodes/ceramic-porcelain").expect(200);
    expect(tiles.body.children[0].icon).toEqual({ kind: "image", url: expect.stringMatching(/65a1b2c3d4e5f60718293a4b$/) });
    // An unknown stored icon falls back too.
    await prisma.catalogNode.update({ where: { id: "cement" }, data: { icon: "no-such-icon" } });
    expect((await http().get("/v1/catalog/nodes/building").expect(200)).body.children[0].icon).toEqual({ kind: "builtin", name: "brick-wall" });
  });

  it("with the switch off, GET /catalog/home returns only non-empty showOnHome nodes", async () => {
    await hideEmptyBranches();
    await prisma.catalogNode.updateMany({ where: { id: { in: ["floors", "building", "floors-other", "bolts"] } }, data: { showOnHome: true } });
    const home = await http().get("/v1/catalog/home").expect(200);
    expect(ids(home.body)).toEqual(["building", "floors", "bolts"]);
    expect(ids((await http().get("/v1/catalog/home?city=khujand").expect(200)).body)).toEqual(["building", "floors"]);
  });

  it("shows empty branches with a count of 0 by default, and hides them once the switch is off", async () => {
    // No settings row: the switch reads as on.
    expect(pairs((await http().get("/v1/catalog/nodes/floors").expect(200)).body.children)).toEqual([
      ["tiles", 3],
      ["floors-other", 0],
    ]);
    expect(pairs((await http().get("/v1/catalog/nodes/building?city=dushanbe").expect(200)).body.children)).toEqual([
      ["cement", 1],
      ["building-other", 0],
    ]);
    await hideEmptyBranches();
    expect(ids((await http().get("/v1/catalog/nodes/floors").expect(200)).body.children)).toEqual(["tiles"]);
  });

  it("never shows an admin-hidden node, even with empty branches shown", async () => {
    await prisma.catalogNode.update({ where: { id: "floors-other" }, data: { hidden: true, showOnHome: true } });
    expect(ids((await http().get("/v1/catalog/nodes/floors").expect(200)).body.children)).toEqual(["tiles"]);
    expect(ids((await http().get("/v1/catalog/home").expect(200)).body)).not.toContain("floors-other");
    await http().get("/v1/catalog/nodes/floors-other").expect(404);
    await http().get("/v1/catalog/nodes/other-floors").expect(404);
  });

  it("an empty level answers with empty lists", async () => {
    const page = await http().get("/v1/catalog/nodes/floors-other").expect(200);
    expect(page.body.node).toMatchObject({ id: "floors-other", count: 0 });
    expect(pairs(page.body.children)).toEqual([["other-floors", 0]]);
    await http().get("/v1/products").query({ nodeId: "floors-other" }).expect(200, []);
    expect((await http().get("/v1/catalog/facets").query({ nodeId: "floors-other" }).expect(200)).body).toEqual({ facets: [], more: [], price: null });
  });

  it("GET /catalog/home shows marked nodes even when empty while the switch is on", async () => {
    await prisma.catalogNode.updateMany({ where: { id: { in: ["floors", "floors-other"] } }, data: { showOnHome: true } });
    expect(pairs((await http().get("/v1/catalog/home").expect(200)).body)).toEqual([
      ["floors", 3],
      ["floors-other", 0],
    ]);
  });
});

describe("product type search", () => {
  it('finds a type by "ПОРТЛАНД", by Tajik text with ӣ ӯ ҳ қ ғ ҷ, and by lower-case English', async () => {
    const ru = await http().get("/v1/catalog/types").query({ search: "ПОРТЛАНД" }).expect(200);
    expect(ids(ru.body)).toEqual(["portland-cement"]);
    expect(ru.body[0]).toMatchObject({ fallback: false });
    expect(names(ru.body[0].path)).toEqual(["Home Improvement & Building Supplies", "Building Materials", "Cement", "Portland cement"]);

    expect(ids((await http().get("/v1/catalog/types").query({ search: "КУНҶА" }).expect(200)).body)).toEqual(["hex-bolt"]);
    expect(ids((await http().get("/v1/catalog/types").query({ search: "САНГИИ" }).expect(200)).body)).toEqual(["porcelain-floor-tile"]);
    expect(ids((await http().get("/v1/catalog/types").query({ search: "ДЕВОРӢ" }).expect(200)).body)).toEqual(["ceramic-wall-tile"]);
    expect(ids((await http().get("/v1/catalog/types").query({ search: "portland" }).expect(200)).body)).toEqual(["portland-cement"]);
    // Wildcards are literal.
    expect((await http().get("/v1/catalog/types").query({ search: "%" }).expect(200)).body).toEqual([]);
  });

  it("does not offer hidden types or types under a hidden branch", async () => {
    await prisma.catalogNode.update({ where: { id: "bolts" }, data: { hidden: true } });
    expect((await http().get("/v1/catalog/types").query({ search: "bolt" }).expect(200)).body).toEqual([]);
  });
});

type FacetLike = { label: string; options?: { value: string; count: number }[] };

describe("products by node and filters", () => {
  const productNames = (body: { name: { en: string } }[]) => names(body).sort();

  it("GET /products?nodeId&filters narrows by choice, range and boolean filters", async () => {
    const list = (query: Record<string, string>) => http().get("/v1/products").query(query).expect(200);
    expect(productNames((await list({ nodeId: "tiles" })).body)).toEqual(["Tile A", "Tile B", "Tile C"]);
    expect(productNames((await list({ nodeId: "tiles", filters: "finish:matte" })).body)).toEqual(["Tile A", "Tile C"]);
    expect(productNames((await list({ nodeId: "tiles", filters: "thickness:9..12" })).body)).toEqual(["Tile B", "Tile C"]);
    expect(productNames((await list({ nodeId: "tiles", filters: "frost:true" })).body)).toEqual(["Tile A"]);
    expect(productNames((await list({ nodeId: "tiles", filters: "finish:matte;application:wall" })).body)).toEqual(["Tile C"]);
    expect(productNames((await list({ nodeId: "tiles", priceMin: "100", priceMax: "130" })).body)).toEqual(["Tile B"]);
    // A shortcut lists its target's products; the suspended supplier's bolt never shows.
    expect(productNames((await list({ nodeId: "shortcut-cement" })).body)).toEqual(["Cement bag", "Cement ton"]);
    expect(productNames((await list({ nodeId: "hex-bolts" })).body)).toEqual(["Bolt grey", "Bolt steel"]);
    expect(productNames((await list({ nodeId: "home", city: "khujand" })).body)).toEqual(["Cement ton", "Tile C"]);
  });

  it("GET /products ignores unknown labels, unknown or retired values and malformed filters", async () => {
    const list = (filters: string) => http().get("/v1/products").query({ nodeId: "tiles", filters }).expect(200);
    for (const filters of ["colour:red", "finish:satin", "%%%;;:", "thickness:abc..", "finish:matte,satin"]) {
      expect((await list(filters)).body.length, filters).toBe(filters === "finish:matte,satin" ? 2 : 3);
    }
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "finish", key: "polished" } }, data: { status: "retired" } });
    expect((await list("finish:polished")).body).toHaveLength(3);
    await http().get("/v1/products").query({ nodeId: "nowhere" }).expect(200, []);
  });

  it("GET /catalog/facets counts each option without its own selection and hides pending values", async () => {
    const tiles = await http().get("/v1/catalog/facets").query({ nodeId: "tiles", filters: "finish:matte" }).expect(200);
    type FacetBody = { label: string; options: { value: string; count: number }[] };
    const byLabel = Object.fromEntries([...tiles.body.facets, ...tiles.body.more].map((f: FacetBody) => [f.label, f]));
    expect(byLabel.finish).toEqual({
      label: "finish",
      name: expect.objectContaining({ en: "Finish" }),
      family: "P2",
      kind: "values",
      options: [
        { value: "matte", name: expect.objectContaining({ en: "Matte" }), count: 2 },
        { value: "polished", name: expect.objectContaining({ en: "Polished" }), count: 1 },
      ],
    });
    expect(byLabel.application!.options.map((o: { value: string; count: number }) => [o.value, o.count])).toEqual([
      ["floor", 2],
      ["wall", 1],
    ]);
    expect(byLabel.thickness).toMatchObject({ kind: "range", min: 8, max: 12, unit: "mm" });
    expect(byLabel.frost).toMatchObject({ kind: "boolean", count: 1 });

    const bolts = await http().get("/v1/catalog/facets").query({ nodeId: "hex-bolts" }).expect(200);
    const material = bolts.body.facets.find((f: { label: string }) => f.label === "material");
    expect(material.options.map((o: { value: string; count: number }) => [o.value, o.count])).toEqual([["steel", 1]]);
  });

  it("GET /catalog/facets counts options within the price range, which itself spans every price", async () => {
    const options = (body: { facets: FacetLike[]; more: FacetLike[] }, label: string) =>
      [...body.facets, ...body.more].find((f) => f.label === label)?.options?.map((o) => [o.value, o.count]);
    const price = { nodeId: "tiles", priceMin: "130", priceMax: "200" };
    const facets = await http().get("/v1/catalog/facets").query(price).expect(200);
    // Only Tile C (150) is in range: every option offered leads to products.
    expect(options(facets.body, "finish")).toEqual([["matte", 1]]);
    expect(facets.body.price).toMatchObject({ min: 90, max: 150 });
    expect(productNames((await http().get("/v1/products").query({ ...price, filters: "finish:matte" }).expect(200)).body)).toEqual(["Tile C"]);
  });

  it("ignores a filter label no product type in view uses, in the list and the facets alike", async () => {
    const list = (filters: string) => http().get("/v1/products").query({ nodeId: "tiles", filters }).expect(200);
    const finish = async (filters: string) =>
      (await http().get("/v1/catalog/facets").query({ nodeId: "tiles", filters }).expect(200)).body.facets
        .concat([])
        .find((f: FacetLike) => f.label === "finish")
        ?.options?.map((o: { value: string; count: number }) => [o.value, o.count]);
    // grade is a cement label: it exists, but no tile type has it.
    expect(productNames((await list("grade:m400")).body)).toEqual(["Tile A", "Tile B", "Tile C"]);
    expect(productNames((await list("grade:m400;finish:matte")).body)).toEqual(["Tile A", "Tile C"]);
    expect(await finish("grade:m400")).toEqual([["matte", 2], ["polished", 1]]);
    // A label an admin took off the type: an old link that names it still lists everything.
    await prisma.productTypeLabel.delete({ where: { productTypeId_labelId: { productTypeId: "porcelain-floor-tile", labelId: "frost" } } });
    expect(productNames((await list("frost:true")).body)).toEqual(["Tile A", "Tile B", "Tile C"]);
  });

  it("GET /catalog/facets omits the price range when matched products use different units", async () => {
    expect((await http().get("/v1/catalog/facets").query({ nodeId: "cement" }).expect(200)).body.price).toBeNull();
    expect((await http().get("/v1/catalog/facets").query({ nodeId: "tiles" }).expect(200)).body.price).toEqual({
      min: 90,
      max: 150,
      unit: expect.objectContaining({ en: "Square metre" }),
    });
  });

  it("GET /products/{id} returns productTypePath and shown-on-page specs with value names", async () => {
    await prisma.productTypeLabel.update({
      where: { productTypeId_labelId: { productTypeId: "porcelain-floor-tile", labelId: "frost" } },
      data: { shownOnPage: false },
    });
    const res = await http().get(`/v1/products/${seeded.tileMatteFloor.id}`).expect(200);
    expect(res.body).toMatchObject({ productTypeId: "porcelain-floor-tile", unitId: "m2", unit: expect.objectContaining({ en: "Square metre" }) });
    expect(ids(res.body.productTypePath)).toEqual(["home", "floors", "tiles", "ceramic-porcelain", "porcelain-floor-tile"]);
    expect(res.body.specs.map((s: { label: string }) => s.label)).toEqual(["finish", "application", "slip", "thickness"]);
    expect(res.body.specs[0]).toEqual({
      label: "finish",
      name: expect.objectContaining({ en: "Finish" }),
      family: "P2",
      fieldType: "single",
      unit: null,
      values: [{ key: "matte", name: expect.objectContaining({ en: "Matte" }) }],
    });
    expect(res.body.specs[3]).toMatchObject({ label: "thickness", fieldType: "number", unit: "mm", number: 8 });

    // A pending suggestion shows as the supplier wrote it.
    const bolt = await http().get(`/v1/products/${seeded.boltBasalt.id}`).expect(200);
    expect(bolt.body.specs[0]).toMatchObject({ label: "material", values: [{ key: "s-basalt1", name: { en: "Basalt", ru: "Basalt", tj: "Basalt" } }] });
  });

  it("GET /products?search matches a product type name and an approved value name", async () => {
    const search = async (q: string) => productNames((await http().get("/v1/products").query({ search: q }).expect(200)).body);
    expect(await search("керамогранит для")).toEqual(["Tile A", "Tile B", "Tile C"]);
    expect(await search("Сталь")).toEqual(["Bolt steel"]);
    // Pending values are not searchable.
    expect(await search("Basalt")).toEqual([]);
  });
});

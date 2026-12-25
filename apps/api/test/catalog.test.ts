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
  it("GET /catalog/nodes lists the categories; GET /catalog/nodes/{id} returns path without pass-through levels and children with counts", async () => {
    const roots = await http().get("/v1/catalog/nodes").expect(200);
    expect(ids(roots.body)).toEqual(["building", "floors", "paint", "hardware"]);
    expect(roots.body[0]).toMatchObject({ level: "category", icon: { kind: "builtin", name: "brick-wall" }, count: 2, linkToId: null });

    const tiles = await http().get("/v1/catalog/nodes/tiles").expect(200);
    expect(ids(tiles.body.path)).toEqual(["floors", "tiles"]);
    expect(tiles.body.children).toEqual([
      { id: "ceramic-porcelain", level: "subgroup", name: expect.objectContaining({ en: "Ceramic & porcelain tile" }), icon: { kind: "builtin", name: "square" }, count: 3, linkToId: null },
      { id: "wall-tiles", level: "subgroup", name: expect.objectContaining({ en: "Wall tile" }), icon: { kind: "builtin", name: "square" }, count: 0, linkToId: null },
    ]);

    // Cements is the group's only subgroup and a pass-through level: the group lists its products itself.
    const cement = await http().get("/v1/catalog/nodes/cement").expect(200);
    expect(ids(cement.body.path)).toEqual(["building", "cement"]);
    expect(cement.body).toMatchObject({ node: { id: "cement", count: 2 }, children: [] });

    const subgroup = await http().get("/v1/catalog/nodes/cements").expect(200);
    expect(ids(subgroup.body.path)).toEqual(["building", "cement", "cements"]);
    expect(subgroup.body.node).toMatchObject({ id: "cements", level: "subgroup", count: 2 });

    await http().get("/v1/catalog/nodes/nowhere").expect(404);
  });

  it("shows a pass-through subgroup that has siblings as itself", async () => {
    await prisma.catalogNode.update({ where: { id: "wall-tiles" }, data: { passThrough: true } });
    expect(ids((await http().get("/v1/catalog/nodes/tiles").expect(200)).body.children)).toEqual(["ceramic-porcelain", "wall-tiles"]);
  });

  it("with the switch off, buyers don't see hidden or empty branches, and counts follow ?city", async () => {
    await hideEmptyBranches();
    // floors-other (only the catch-all subgroup, no products) is empty.
    expect(ids((await http().get("/v1/catalog/nodes/floors").expect(200)).body.children)).toEqual(["tiles"]);
    expect(ids((await http().get("/v1/catalog/nodes/tiles").expect(200)).body.children)).toEqual(["ceramic-porcelain"]);
    const khujand = await http().get("/v1/catalog/nodes?city=khujand").expect(200);
    expect(pairs(khujand.body)).toEqual([
      ["building", 1],
      ["floors", 1],
      ["hardware", 1],
    ]);

    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { hidden: true } });
    expect(ids((await http().get("/v1/catalog/nodes").expect(200)).body)).toEqual(["building", "hardware"]);
    await http().get("/v1/catalog/nodes/tiles").expect(404);
    // A node under a hidden one is hidden too.
    await http().get("/v1/catalog/nodes/ceramic-porcelain").expect(404);
  });

  it("a shortcut child takes its target's count", async () => {
    const hardware = await http().get("/v1/catalog/nodes/hardware").expect(200);
    expect(hardware.body.children.map((c: { id: string; count: number; linkToId: string | null }) => [c.id, c.count, c.linkToId])).toEqual([
      ["shortcut-cement", 2, "cement"],
      ["bolts", 2, null],
    ]);
    // In Khujand there are no bolts, but the shortcut keeps Hardware reachable.
    const khujand = await http().get("/v1/catalog/nodes?city=khujand").expect(200);
    expect(pairs(khujand.body).find(([id]) => id === "hardware")).toEqual(["hardware", 1]);
  });

  it("a node without an icon inherits the nearest ancestor's; a media icon serializes as an image url", async () => {
    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { icon: "media:65a1b2c3d4e5f60718293a4b" } });
    const floors = await http().get("/v1/catalog/nodes/floors").expect(200);
    expect(floors.body.children[0].icon).toEqual({ kind: "image", url: expect.stringMatching(/\/files\/65a1b2c3d4e5f60718293a4b$/) });
    const tiles = await http().get("/v1/catalog/nodes/tiles").expect(200);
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
    // Its one subgroup is a pass-through level.
    expect(page.body.children).toEqual([]);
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

describe("subgroup search", () => {
  const found = async (search: string) => ids((await http().get("/v1/catalog/subgroups").query({ search }).expect(200)).body);

  it("matches the subgroup's, its group's or its category's words, in any language and order", async () => {
    const ru = await http().get("/v1/catalog/subgroups").query({ search: "цемент" }).expect(200);
    expect(ids(ru.body)).toEqual(["cements"]);
    expect(ru.body[0]).toMatchObject({ id: "cements", fallback: false });
    expect(names(ru.body[0].path)).toEqual(["Building Materials", "Cement", "Cements"]);

    // One word from the category, one from the subgroup.
    expect(await found("керамогранит полы")).toEqual(["ceramic-porcelain"]);
    expect(await found("плитка настенная")).toEqual(["wall-tiles"]);
    // A word every subgroup of a category shares: the category's.
    expect(await found("Floors")).toEqual(["ceramic-porcelain", "wall-tiles", "other-floors"]);
    expect(await found("цемент болт")).toEqual([]);
  });

  it("matches the values of a subgroup's identity (P1) choice fields, so a kind finds its subgroup", async () => {
    // Portland cement is a value of Cements' cement type; Material (P2) values don't count.
    expect(await found("ПОРТЛАНД")).toEqual(["cements"]);
    expect(await found("сементи портланд")).toEqual(["cements"]);
    expect(await found("M500")).toEqual(["cements"]);
    expect(await found("steel")).toEqual([]);
  });

  it("folds case in Tajik letters and takes wildcards literally", async () => {
    expect(await found("КУНҶА")).toEqual(["hex-bolts"]);
    expect(await found("САНГӢ")).toEqual(["ceramic-porcelain"]);
    expect(await found("ДЕВОРӢ")).toEqual(["wall-tiles"]);
    expect(await found("%")).toEqual([]);
    expect(await found("_")).toEqual([]);
  });

  it("never offers shortcuts, hidden subgroups or subgroups under a hidden branch", async () => {
    // shortcut-cement (in Hardware) is named Cement too.
    expect(await found("Hardware cement")).toEqual([]);
    await prisma.catalogNode.update({ where: { id: "bolts" }, data: { hidden: true } });
    expect(await found("bolt")).toEqual([]);
    await prisma.catalogNode.update({ where: { id: "wall-tiles" }, data: { hidden: true } });
    expect(await found("плитка")).toEqual(["ceramic-porcelain"]);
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
    expect(productNames((await list({ city: "khujand" })).body)).toEqual(["Cement ton", "Tile C"]);
    expect(productNames((await list({ nodeId: "floors", city: "khujand" })).body)).toEqual(["Tile C"]);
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

  it("facets count only the fields of the subgroups in view", async () => {
    // A wall tile next to the porcelain ones, holding a frost value its own subgroup has no field for
    // (left from before a move or an edit of the rules).
    await prisma.product.create({
      data: {
        supplierId: seeded.suppliers.D.id,
        name: { en: "Wall tile", ru: "Wall tile", tj: "Wall tile" },
        attributes: { en: "", ru: "", tj: "" },
        price: 60,
        stock: 10,
        subgroupId: "wall-tiles",
        unitId: "m2",
        specs: { finish: "glossy", application: ["wall"], thickness: 7, frost: true },
      },
    });
    const facets = async (nodeId: string) => {
      const body = (await http().get("/v1/catalog/facets").query({ nodeId }).expect(200)).body as { facets: FacetLike[]; more: FacetLike[] };
      return Object.fromEntries([...body.facets, ...body.more].map((f) => [f.label, f]));
    };
    const tiles = await facets("tiles");
    // Finish is a filter in both subgroups: Wall tile's glossy counts beside the porcelain ones.
    expect(tiles.finish!.options!.map((o) => [o.value, o.count])).toEqual([["matte", 2], ["polished", 1], ["glossy", 1]]);
    // Frost is a field of Ceramic & porcelain only: the wall tile's stray value is not counted.
    expect(tiles.frost).toMatchObject({ kind: "boolean", count: 1 });
    expect(tiles.thickness).toMatchObject({ min: 7, max: 12 });
    // In Wall tile alone there is no frost filter at all.
    expect(Object.keys(await facets("wall-tiles")).sort()).toEqual(["application", "finish", "thickness"]);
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

  it("ignores a filter label no subgroup in view uses, in the list and the facets alike", async () => {
    const list = (filters: string) => http().get("/v1/products").query({ nodeId: "tiles", filters }).expect(200);
    const finish = async (filters: string) =>
      (await http().get("/v1/catalog/facets").query({ nodeId: "tiles", filters }).expect(200)).body.facets
        .concat([])
        .find((f: FacetLike) => f.label === "finish")
        ?.options?.map((o: { value: string; count: number }) => [o.value, o.count]);
    // grade is a cement label: it exists, but no tile subgroup has it.
    expect(productNames((await list("grade:m400")).body)).toEqual(["Tile A", "Tile B", "Tile C"]);
    expect(productNames((await list("grade:m400;finish:matte")).body)).toEqual(["Tile A", "Tile C"]);
    expect(await finish("grade:m400")).toEqual([["matte", 2], ["polished", 1]]);
    // A label an admin took off the subgroup: an old link that names it still lists everything.
    await prisma.subgroupLabel.delete({ where: { subgroupId_labelId: { subgroupId: "ceramic-porcelain", labelId: "frost" } } });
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

  it("GET /products/{id} returns subgroupPath and shown-on-page specs with value names", async () => {
    await prisma.subgroupLabel.update({
      where: { subgroupId_labelId: { subgroupId: "ceramic-porcelain", labelId: "frost" } },
      data: { shownOnPage: false },
    });
    const res = await http().get(`/v1/products/${seeded.tileMatteFloor.id}`).expect(200);
    expect(res.body).toMatchObject({ subgroupId: "ceramic-porcelain", unitId: "m2", unit: expect.objectContaining({ en: "Square metre" }) });
    expect(ids(res.body.subgroupPath)).toEqual(["floors", "tiles", "ceramic-porcelain"]);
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

  it("GET /products?search matches a subgroup name and an approved value name", async () => {
    const search = async (q: string) => productNames((await http().get("/v1/products").query({ search: q }).expect(200)).body);
    expect(await search("плитка и керамогранит")).toEqual(["Tile A", "Tile B", "Tile C"]);
    expect(await search("Сталь")).toEqual(["Bolt steel"]);
    // Pending values are not searchable.
    expect(await search("Basalt")).toEqual([]);
  });
});

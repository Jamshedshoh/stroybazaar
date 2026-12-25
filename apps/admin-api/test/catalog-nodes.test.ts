import { prisma } from "@stroybazaar/db";
import { mediaStore, ObjectId } from "@stroybazaar/media-store";
import { listedCounts, signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const t = (en: string) => ({ en, ru: `${en} ru`, tj: `${en} tj` });

let admin: { Authorization: string };
let buyer: { Authorization: string };

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await (await mediaStore()).db.dropDatabase();
  await seedCatalog();
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  const b = await prisma.user.create({ data: { phone: "+992925550101", phoneVerifiedAt: new Date() } });
  admin = bearer((await signAccessToken(a.id)).token);
  buyer = bearer((await signAccessToken(b.id)).token);
});
afterAll(async () => (await mediaStore()).close());

const ancestors = async (id: string) => (await prisma.catalogNode.findUniqueOrThrow({ where: { id } })).ancestorIds;
const node = (body: object) => http().post("/v1/catalog/nodes").set(admin).send(body);
const edit = (id: string, body: object) => http().patch(`/v1/catalog/nodes/${id}`).set(admin).send(body);

async function media(kind: "library" | "upload") {
  const _id = new ObjectId();
  const now = new Date();
  await (await mediaStore()).media.insertOne({
    _id,
    kind,
    supplierId: null,
    categoryId: null,
    uploadedById: "u-1",
    mimeType: "image/png",
    byteSize: 10,
    caption: null,
    description: null,
    textStatus: "approved",
    moderatedById: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  });
  return _id.toHexString();
}

async function listedProduct(productTypeId: string) {
  const supplier = await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("Town"), phones: [], languages: ["ru"] } });
  return prisma.product.create({
    data: { supplierId: supplier.id, name: t("Thing"), unit: t("m2"), attributes: t(""), price: 10, productTypeId, unitId: "m2", specs: {} },
  });
}

describe("admin catalog nodes", () => {
  it("non-admins get 403 on every catalog route", async () => {
    const routes = [
      http().get("/v1/catalog/nodes"),
      http().get("/v1/catalog/nodes/home"),
      http().post("/v1/catalog/nodes").send({ id: "x", parentId: null, level: "department", name: t("X") }),
      http().patch("/v1/catalog/nodes/home").send({ hidden: true }),
      http().delete("/v1/catalog/nodes/home"),
      http().get("/v1/catalog/units"),
      http().post("/v1/catalog/units").send({ id: "kg", name: t("Kilogram") }),
      http().patch("/v1/catalog/units/bag").send({ hidden: true }),
      http().get("/v1/catalog/review"),
    ];
    for (const req of routes) expect((await req.set(buyer)).status).toBe(403);
    await http().get("/v1/catalog/nodes").expect(401);
  });

  it("lists children and finds nodes at any level with their path", async () => {
    const roots = await http().get("/v1/catalog/nodes").set(admin).expect(200);
    expect(roots.body.map((n: { id: string }) => n.id)).toEqual(["home", "industrial"]);
    // Admins see the real structure: pass-through levels and empty branches included.
    const building = await http().get("/v1/catalog/nodes?parentId=cement").set(admin).expect(200);
    expect(building.body).toEqual([
      expect.objectContaining({ id: "cement-all", passThrough: true, childCount: 1, productCount: 0, imported: true, needsReview: ["tj"] }),
    ]);
    const found = await http().get("/v1/catalog/nodes").query({ search: "КЕРАМОГРАНИТ" }).set(admin).expect(200);
    // The subgroup "Керамическая плитка и керамогранит" and the type "Керамогранит для пола".
    expect(found.body.map((n: { id: string }) => n.id)).toEqual(["ceramic-porcelain", "porcelain-floor-tile"]);
    expect(found.body[1].path.map((n: { id: string }) => n.id)).toEqual(["home", "floors", "tiles", "ceramic-porcelain", "porcelain-floor-tile"]);

    const page = await http().get("/v1/catalog/nodes/cement").set(admin).expect(200);
    expect(page.body.node).toMatchObject({ id: "cement", level: "group", icon: "layers", childCount: 1 });
    expect(page.body.path.map((n: { id: string }) => n.id)).toEqual(["home", "building", "cement"]);
    expect(page.body.children.map((n: { id: string }) => n.id)).toEqual(["cement-all"]);
    await http().get("/v1/catalog/nodes/nowhere").set(admin).expect(404);
  });

  it("creates a child one level down and refuses a wrong level or a taken key", async () => {
    const created = await node({ id: "mortar", parentId: "building", level: "group", name: t("Mortar") }).expect(201);
    expect(created.body).toMatchObject({ id: "mortar", level: "group", sortOrder: 2, imported: false, needsReview: [], childCount: 0, productCount: 0 });
    expect(await ancestors("mortar")).toEqual(["home", "building"]);
    await node({ id: "dry-mix", parentId: "mortar", level: "subgroup", name: t("Dry mix") }).expect(201);
    expect(await ancestors("dry-mix")).toEqual(["home", "building", "mortar"]);
    await node({ id: "garden", parentId: null, level: "department", name: t("Garden") }).expect(201);

    const wrong = [
      { id: "x-1", parentId: "building", level: "subgroup", name: t("X") },
      { id: "x-2", parentId: "home", level: "department", name: t("X") },
      { id: "x-3", parentId: null, level: "category", name: t("X") },
    ];
    for (const body of wrong) expect((await node(body).expect(422)).body.code, body.id).toBe("WRONG_LEVEL");
    expect((await node({ id: "x-4", parentId: "nowhere", level: "group", name: t("X") }).expect(422)).body.code).toBe("UNKNOWN_PARENT");
    expect((await node({ id: "cement", parentId: "building", level: "group", name: t("X") }).expect(409)).body.code).toBe("KEY_TAKEN");
    await node({ id: "Bad Key", parentId: "building", level: "group", name: t("X") }).expect(422);
    await node({ id: "x-5", parentId: "building", level: "group", name: { en: "X", ru: "", tj: "X" } }).expect(422);

    const shortcut = await node({ id: "shortcut-tiles", parentId: "hardware", level: "group", name: t("Tile"), linkToId: "tiles" }).expect(201);
    expect(shortcut.body.linkToId).toBe("tiles");
    for (const linkToId of ["shortcut-cement", "nowhere", "home"]) {
      expect((await node({ id: "x-6", parentId: "hardware", level: "group", name: t("X"), linkToId }).expect(422)).body.code, linkToId).toBe(
        "BAD_SHORTCUT",
      );
    }
  });

  it("edits names, icon (builtin and library media), flags and sort order; refuses an unknown icon", async () => {
    const edited = await edit("cement", { name: t("Cement & binders"), icon: "cylinder", sortOrder: 5, showOnHome: true, hidden: true }).expect(200);
    expect(edited.body).toMatchObject({ name: t("Cement & binders"), icon: "cylinder", sortOrder: 5, showOnHome: true, hidden: true });

    const library = await media("library");
    expect((await edit("cement", { icon: `media:${library}` }).expect(200)).body.icon).toBe(`media:${library}`);
    for (const icon of [`media:${await media("upload")}`, `media:${new ObjectId().toHexString()}`, "media:nope", "no-such-icon"]) {
      expect((await edit("cement", { icon }).expect(422)).body.code, icon).toBe("UNKNOWN_ICON");
    }
    expect((await edit("cement", { icon: null }).expect(200)).body.icon).toBeNull();

    expect((await edit("portland-cement", { passThrough: true }).expect(422)).body.code).toBe("WRONG_LEVEL");
    expect((await edit("cement", { fallback: true }).expect(422)).body.code).toBe("WRONG_LEVEL");
    expect((await edit("portland-cement", { fallback: true }).expect(200)).body.fallback).toBe(true);
    expect((await edit("cement-all", { passThrough: false }).expect(200)).body.passThrough).toBe(false);
    await edit("cement", { name: { en: "Cement", ru: " ", tj: "Семент" } }).expect(422);
    await edit("nowhere", { hidden: true }).expect(404);
  });

  it("moving a group rewrites ancestorIds of all descendants, and buyer counts follow", async () => {
    await listedProduct("porcelain-floor-tile");
    await listedProduct("porcelain-floor-tile");
    expect((await listedCounts()).get("floors")).toBe(2);

    const moved = await edit("tiles", { parentId: "building" }).expect(200);
    expect(moved.body).toMatchObject({ id: "tiles", sortOrder: 2 });
    expect(await ancestors("tiles")).toEqual(["home", "building"]);
    expect(await ancestors("ceramic-porcelain")).toEqual(["home", "building", "tiles"]);
    expect(await ancestors("porcelain-floor-tile")).toEqual(["home", "building", "tiles", "ceramic-porcelain"]);
    expect(await ancestors("floors-other")).toEqual(["home", "floors"]);
    const counts = await listedCounts();
    expect([counts.get("building"), counts.get("floors")]).toEqual([2, undefined]);
    const building = await http().get("/v1/catalog/nodes?parentId=building").set(admin).expect(200);
    expect(building.body.find((n: { id: string }) => n.id === "tiles")).toMatchObject({ productCount: 2 });

    // Across departments too.
    await edit("tiles", { parentId: "hardware" }).expect(200);
    expect(await ancestors("porcelain-floor-tile")).toEqual(["industrial", "hardware", "tiles", "ceramic-porcelain"]);
    expect((await listedCounts()).get("industrial")).toBe(2);
  });

  it("refuses moving under a wrong-level parent or under its own descendant", async () => {
    const moves: [string, string][] = [
      ["tiles", "home"],
      ["tiles", "ceramic-porcelain"],
      ["ceramic-porcelain", "ceramic-porcelain"],
      ["tiles", "shortcut-cement"],
      ["tiles", "nowhere"],
      ["home", "building"],
    ];
    for (const [id, parentId] of moves) {
      expect((await edit(id, { parentId }).expect(422)).body.code, `${id} -> ${parentId}`).toBe("BAD_MOVE");
    }
    expect(await ancestors("porcelain-floor-tile")).toEqual(["home", "floors", "tiles", "ceramic-porcelain"]);
  });

  it("deletes only admin-made empty nodes", async () => {
    expect((await http().delete("/v1/catalog/nodes/other-floors").set(admin).expect(409)).body.code).toBe("NODE_IN_USE");
    await node({ id: "mortar", parentId: "building", level: "group", name: t("Mortar") }).expect(201);
    await node({ id: "mortar-all", parentId: "mortar", level: "subgroup", name: t("Mortar") }).expect(201);
    await node({ id: "tile-glue", parentId: "mortar-all", level: "productType", name: t("Tile glue") }).expect(201);
    await listedProduct("tile-glue");
    for (const id of ["mortar", "tile-glue"]) {
      expect((await http().delete(`/v1/catalog/nodes/${id}`).set(admin).expect(409)).body.code, id).toBe("NODE_IN_USE");
    }
    // A node a shortcut points at is in use too.
    await node({ id: "plaster", parentId: "building", level: "group", name: t("Plaster") }).expect(201);
    await node({ id: "shortcut-plaster", parentId: "hardware", level: "group", name: t("Plaster"), linkToId: "plaster" }).expect(201);
    expect((await http().delete("/v1/catalog/nodes/plaster").set(admin).expect(409)).body.code).toBe("NODE_IN_USE");
    await http().delete("/v1/catalog/nodes/shortcut-plaster").set(admin).expect(204);
    await http().delete("/v1/catalog/nodes/plaster").set(admin).expect(204);

    await prisma.product.deleteMany({});
    await http().delete("/v1/catalog/nodes/tile-glue").set(admin).expect(204);
    await http().delete("/v1/catalog/nodes/mortar-all").set(admin).expect(204);
    await http().delete("/v1/catalog/nodes/mortar").set(admin).expect(204);
    await http().delete("/v1/catalog/nodes/mortar").set(admin).expect(404);
  });

  it("reviewed clears flagged languages, and the review queue lists remaining ones by language", async () => {
    expect((await edit("portland-cement", { reviewed: ["tj"] }).expect(200)).body.needsReview).toEqual([]);

    const nodes = await http().get("/v1/catalog/review?language=tj&kind=node").set(admin).expect(200);
    const ids = nodes.body.map((i: { id: string }) => i.id);
    expect(ids).toContain("cement");
    expect(ids).not.toContain("portland-cement");
    expect(ids).not.toContain("hex-bolt");
    expect(ids).toEqual([...ids].sort());
    expect(nodes.body[0]).toEqual({ kind: "node", id: ids[0], name: expect.any(Object), needsReview: ["tj"] });

    const values = await http().get("/v1/catalog/review?language=tj&kind=value").set(admin).expect(200);
    expect(values.body).toContainEqual({ kind: "value", id: "steel", labelId: "material", name: expect.objectContaining({ en: "Steel" }), needsReview: ["tj"] });

    const all = await http().get("/v1/catalog/review?language=tj").set(admin).expect(200);
    const kinds = all.body.map((i: { kind: string }) => i.kind);
    expect([...new Set(kinds)]).toEqual(["node", "label", "value"]);
    expect((await http().get("/v1/catalog/review?language=ru").set(admin).expect(200)).body).toEqual([]);

    await prisma.sellUnit.update({ where: { id: "bag" }, data: { needsReview: ["ru", "tj"] } });
    await http().patch("/v1/catalog/units/bag").set(admin).send({ reviewed: ["ru"] }).expect(200);
    expect((await http().get("/v1/catalog/review?language=ru").set(admin).expect(200)).body).toEqual([]);
    expect((await http().get("/v1/catalog/review?kind=unit").set(admin).expect(200)).body).toEqual([
      { kind: "unit", id: "bag", name: expect.objectContaining({ en: "Bag" }), needsReview: ["tj"] },
    ]);
  });

  it("creates, renames and hides units", async () => {
    await listedProduct("porcelain-floor-tile");
    const units = await http().get("/v1/catalog/units").set(admin).expect(200);
    expect(units.body.map((u: { id: string }) => u.id)).toEqual(["bag", "t", "piece", "m2"]);
    expect(units.body[3]).toMatchObject({ id: "m2", productCount: 1, hidden: false, imported: true });

    const kg = await http().post("/v1/catalog/units").set(admin).send({ id: "kg", name: t("Kilogram"), aliases: ["kg", "кг"] }).expect(201);
    expect(kg.body).toMatchObject({ id: "kg", sortOrder: 4, aliases: ["kg", "кг"], imported: false, productCount: 0 });
    expect((await http().post("/v1/catalog/units").set(admin).send({ id: "bag", name: t("Bag") }).expect(409)).body.code).toBe("KEY_TAKEN");

    const renamed = await http().patch("/v1/catalog/units/kg").set(admin).send({ name: t("Kilo"), hidden: true, sortOrder: 0 }).expect(200);
    expect(renamed.body).toMatchObject({ name: t("Kilo"), hidden: true, sortOrder: 0 });
    await http().patch("/v1/catalog/units/nope").set(admin).send({ hidden: true }).expect(404);
  });
});

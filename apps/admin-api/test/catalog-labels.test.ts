import { prisma, type Prisma } from "@stroybazaar/db";
import { catalogDisplay, catalogFacets, signAccessToken, subgroupLabels } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const t = (en: string) => ({ en, ru: `${en} ru`, tj: `${en} tj` });

let admin: { Authorization: string };
let mine: string;
let other: string;

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  const a = await prisma.user.create({ data: { phone: "+992900000009", role: "admin", phoneVerifiedAt: new Date() } });
  admin = { Authorization: `Bearer ${(await signAccessToken(a.id)).token}` };
  const supplier = async (name: string) =>
    (await prisma.supplier.create({ data: { name, status: "verified", location: t("Town"), phones: [], languages: ["ru"] } })).id;
  mine = await supplier("Mine");
  other = await supplier("Other");
});

type Specs = Record<string, Prisma.InputJsonValue>;
const product = (subgroupId: string, specs: Specs, opts: { active?: boolean; incomplete?: boolean; supplierId?: string; classNote?: string } = {}) =>
  prisma.product.create({
    data: {
      supplierId: opts.supplierId ?? mine,
      name: t(`${subgroupId} product`),
      attributes: t(""),
      price: 10,
      subgroupId,
      unitId: "piece",
      specs,
      active: opts.active ?? true,
      incomplete: opts.incomplete ?? false,
      classNote: opts.classNote ?? null,
    },
  });
const stored = async (id: string) => prisma.product.findUniqueOrThrow({ where: { id } });
const tileSpecs = { material: "porcelain", finish: "matte", application: ["floor"], slip: "r10", thickness: 8, frost: true };
const pending = (key: string, name: string, supplierId = mine) =>
  prisma.labelValue.create({ data: { labelId: "material", key, name: { en: name, ru: name, tj: name }, status: "pending", suggestedBySupplierId: supplierId } });

describe("admin labels and values", () => {
  it("edits a label and its values; refuses a fieldType change while in use", async () => {
    expect((await http().get("/v1/catalog/labels?search=FIN").set(admin).expect(200)).body.map((l: { id: string }) => l.id)).toEqual(["finish"]);
    const all = await http().get("/v1/catalog/labels").set(admin).expect(200);
    expect(all.body.map((l: { id: string }) => l.id)).toEqual(["application", "cement-type", "finish", "frost", "grade", "material", "series", "slip", "thickness"]);

    await product("ceramic-porcelain", tileSpecs);
    const finish = await http().get("/v1/catalog/labels/finish").set(admin).expect(200);
    expect(finish.body.label).toMatchObject({ id: "finish", family: "P2", fieldType: "single", unit: null, imported: true, needsReview: ["tj"] });
    expect(finish.body.subgroupCount).toBe(3);
    expect(finish.body.values.map((v: { key: string; status: string; productCount: number }) => [v.key, v.status, v.productCount])).toEqual([
      ["matte", "approved", 1],
      ["polished", "approved", 0],
      ["glossy", "approved", 0],
    ]);

    const edited = await http()
      .patch("/v1/catalog/labels/finish")
      .set(admin)
      .send({ name: t("Surface"), description: t("How it looks"), allowSuggestions: true, reviewed: ["tj"] })
      .expect(200);
    expect(edited.body).toMatchObject({ name: t("Surface"), description: t("How it looks"), allowSuggestions: true, needsReview: [] });

    const satin = await http().post("/v1/catalog/labels/finish/values").set(admin).send({ key: "satin", name: t("Satin") }).expect(201);
    expect(satin.body).toMatchObject({ key: "satin", status: "approved", sortOrder: 3, imported: false, productCount: 0 });
    expect((await http().post("/v1/catalog/labels/finish/values").set(admin).send({ key: "satin", name: t("X") }).expect(409)).body.code).toBe("KEY_TAKEN");
    const renamed = await http().patch("/v1/catalog/labels/finish/values/satin").set(admin).send({ name: t("Silk"), sortOrder: 0 }).expect(200);
    expect(renamed.body).toMatchObject({ key: "satin", name: t("Silk"), sortOrder: 0 });
    expect((await http().post("/v1/catalog/labels/thickness/values").set(admin).send({ key: "x", name: t("X") }).expect(422)).body.code).toBe("NOT_A_CHOICE");
    await http().patch("/v1/catalog/labels/finish/values/nope").set(admin).send({ sortOrder: 1 }).expect(404);

    expect((await http().patch("/v1/catalog/labels/finish").set(admin).send({ fieldType: "multi" }).expect(409)).body.code).toBe("LABEL_IN_USE");
    expect((await http().patch("/v1/catalog/labels/grade").set(admin).send({ fieldType: "multi" }).expect(200)).body.fieldType).toBe("multi");

    const colour = { id: "colour", name: t("Colour"), family: "P2", fieldType: "single", values: [{ key: "red", name: t("Red") }] };
    const created = await http().post("/v1/catalog/labels").set(admin).send(colour).expect(201);
    expect(created.body).toMatchObject({ id: "colour", imported: false, valueCount: 1, subgroupCount: 0 });
    expect((await http().post("/v1/catalog/labels").set(admin).send({ ...colour, id: "finish" }).expect(409)).body.code).toBe("KEY_TAKEN");
    const length = { id: "length", name: t("Length"), family: "P5", fieldType: "number" };
    for (const unit of [undefined, "inches"]) {
      expect((await http().post("/v1/catalog/labels").set(admin).send({ ...length, unit }).expect(422)).body.code, String(unit)).toBe("BAD_UNIT");
    }
    expect((await http().post("/v1/catalog/labels").set(admin).send({ ...length, unit: "m²" }).expect(201)).body.unit).toBe("m²");
  });

  it("retiring a value hides it from supplier choices and facets but keeps it on products", async () => {
    const tile = await product("ceramic-porcelain", { ...tileSpecs, finish: "polished" });
    const retired = await http().patch("/v1/catalog/labels/finish/values/polished").set(admin).send({ status: "retired" }).expect(200);
    expect(retired.body).toMatchObject({ status: "retired", productCount: 1 });

    const finish = (await subgroupLabels("ceramic-porcelain", { supplierId: mine })).find((r) => r.label.id === "finish")!;
    expect(finish.field.values).toEqual(["matte"]);
    const { facets, more } = await catalogFacets([await stored(tile.id)], {});
    expect([...facets, ...more].find((f) => f.label === "finish")).toBeUndefined();

    const [display] = await catalogDisplay([await stored(tile.id)]);
    expect(display!.specs.find((s) => s.label === "finish")!.values).toEqual([{ key: "polished", name: expect.objectContaining({ en: "Polished" }) }]);
    expect(((await stored(tile.id)).specs as Specs).finish).toBe("polished");
  });

  it("merging a value rewrites single and multi specs and subgroup value lists", async () => {
    const a = await product("ceramic-porcelain", { ...tileSpecs, finish: "polished", application: ["wall", "roof"] });
    const b = await product("ceramic-porcelain", { ...tileSpecs, application: ["roof", "floor"] });

    await http().post("/v1/catalog/labels/finish/values/polished/merge").set(admin).send({ into: "glossy" }).expect(200);
    expect(((await stored(a.id)).specs as Specs).finish).toBe("glossy");
    const glossy = await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "finish", key: "glossy" } } });
    expect(await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "finish", key: "polished" } } })).toMatchObject({
      status: "retired",
      mergedIntoId: glossy.id,
    });
    const typeFinish = await prisma.subgroupLabel.findUniqueOrThrow({
      where: { subgroupId_labelId: { subgroupId: "ceramic-porcelain", labelId: "finish" } },
    });
    expect(typeFinish.values).toEqual(["matte", "glossy"]);

    await http().post("/v1/catalog/labels/application/values/roof/merge").set(admin).send({ into: "wall" }).expect(200);
    expect(((await stored(a.id)).specs as Specs).application).toEqual(["wall"]);
    expect(((await stored(b.id)).specs as Specs).application).toEqual(["wall", "floor"]);
    // A condition on the merged value follows it.
    await http().post("/v1/catalog/labels/application/values/floor/merge").set(admin).send({ into: "wall" }).expect(200);
    expect(((await stored(b.id)).specs as Specs).application).toEqual(["wall"]);
    const slip = await prisma.subgroupLabel.findUniqueOrThrow({
      where: { subgroupId_labelId: { subgroupId: "ceramic-porcelain", labelId: "slip" } },
    });
    expect([slip.conditionLabel, slip.conditionValue]).toEqual(["application", "wall"]);

    for (const into of ["matte-x", "matte", "polished"]) {
      const from = into === "matte" ? "matte" : "glossy";
      expect((await http().post(`/v1/catalog/labels/finish/values/${from}/merge`).set(admin).send({ into }).expect(422)).body.code, into).toBe("BAD_MERGE");
    }
  });
});

describe("admin subgroup labels", () => {
  it("making a label required reports newlyIncomplete and never unlists", async () => {
    const listed = await product("hex-bolts", { material: "steel", thickness: 6 });
    const draft = await product("hex-bolts", { material: "steel", thickness: 6 }, { active: false });
    const rule = { requirement: "required", condition: null, values: [], filter: true, shownOnPage: true, sortOrder: 2 };

    const put = await http().put("/v1/catalog/subgroups/hex-bolts/labels/finish").set(admin).send(rule).expect(200);
    expect(put.body).toMatchObject({ newlyIncomplete: 1, subgroupLabel: { labelId: "finish", requirement: "required", filter: true, sortOrder: 2 } });
    expect(await stored(listed.id)).toMatchObject({ active: true, incomplete: true });
    expect(await stored(draft.id)).toMatchObject({ active: false, incomplete: true });
    const labels = await http().get("/v1/catalog/subgroups/hex-bolts/labels").set(admin).expect(200);
    expect(labels.body.map((l: { labelId: string }) => l.labelId)).toEqual(["material", "thickness", "finish"]);

    expect((await http().put("/v1/catalog/subgroups/hex-bolts/labels/finish").set(admin).send({ ...rule, requirement: "optional" }).expect(200)).body.newlyIncomplete).toBe(0);
    expect(await stored(listed.id)).toMatchObject({ active: true, incomplete: false });

    const bad = [
      [{ ...rule, values: ["no-such"] }, "UNKNOWN_VALUE"],
      [{ ...rule, requirement: "conditional" }, "BAD_CONDITION"],
      [{ ...rule, requirement: "conditional", condition: { label: "application", value: "floor" } }, "BAD_CONDITION"],
      [{ ...rule, requirement: "conditional", condition: { label: "material", value: "gold" } }, "BAD_CONDITION"],
      [{ ...rule, condition: { label: "material", value: "steel" } }, "BAD_CONDITION"],
    ] as const;
    for (const [body, code] of bad) expect((await http().put("/v1/catalog/subgroups/hex-bolts/labels/finish").set(admin).send(body).expect(422)).body.code).toBe(code);
    const conditional = { ...rule, requirement: "conditional", condition: { label: "material", value: "copper" } };
    await http().put("/v1/catalog/subgroups/hex-bolts/labels/finish").set(admin).send(conditional).expect(200);
    await http().put("/v1/catalog/subgroups/nowhere/labels/finish").set(admin).send(rule).expect(404);
    await http().put("/v1/catalog/subgroups/hex-bolts/labels/nowhere").set(admin).send(rule).expect(404);
  });

  it("removing a used label from a subgroup needs confirm", async () => {
    const bolt = await product("hex-bolts", { material: "steel", thickness: 6 });
    const refused = await http().delete("/v1/catalog/subgroups/hex-bolts/labels/thickness").set(admin).expect(409);
    expect(refused.body).toMatchObject({ code: "LABEL_IN_USE", details: { products: 1 } });
    await http().delete("/v1/catalog/subgroups/hex-bolts/labels/thickness?confirm=true").set(admin).expect(204);
    expect(await stored(bolt.id)).toMatchObject({ specs: { material: "steel" }, incomplete: false });
    expect((await http().get("/v1/catalog/subgroups/hex-bolts/labels").set(admin).expect(200)).body.map((l: { labelId: string }) => l.labelId)).toEqual(["material"]);
    await http().delete("/v1/catalog/subgroups/hex-bolts/labels/finish").set(admin).expect(404);
    // Another label's condition depends on it.
    const condition = await http().delete("/v1/catalog/subgroups/ceramic-porcelain/labels/application?confirm=true").set(admin).expect(409);
    expect(condition.body).toMatchObject({ code: "LABEL_IS_CONDITION", details: { labels: ["slip"] } });
  });
});

describe("admin suggestions and products", () => {
  it("approving a suggestion with a new key rewrites products' specs and offers it to everyone", async () => {
    const value = await pending("s-abc123", "Titanium");
    const bolt = await product("hex-bolts", { material: "s-abc123", thickness: 6 });
    const list = await http().get("/v1/catalog/suggestions").set(admin).expect(200);
    expect(list.body.values).toEqual([
      { id: value.id, label: "material", key: "s-abc123", text: "Titanium", supplier: { id: mine, name: "Mine" }, products: [{ id: bolt.id, name: expect.objectContaining({ en: "hex-bolts product" }) }] },
    ]);

    expect((await http().post(`/v1/catalog/suggestions/${value.id}/approve`).set(admin).send({ key: "steel" }).expect(409)).body.code).toBe("KEY_TAKEN");
    const approved = await http().post(`/v1/catalog/suggestions/${value.id}/approve`).set(admin).send({ key: "titanium", name: t("Titanium") }).expect(200);
    expect(approved.body).toMatchObject({ key: "titanium", status: "approved", name: t("Titanium") });
    expect(((await stored(bolt.id)).specs as Specs).material).toBe("titanium");
    const offered = (await subgroupLabels("hex-bolts", { supplierId: other })).find((r) => r.label.id === "material")!;
    expect(offered.field.values).toContain("titanium");
    expect((await http().get("/v1/catalog/suggestions").set(admin).expect(200)).body.values).toEqual([]);
    await http().post(`/v1/catalog/suggestions/${value.id}/approve`).set(admin).send({}).expect(404);
  });

  it("rejecting a suggestion removes it, sets catalogNotice and recomputes incomplete", async () => {
    const value = await pending("s-x1", "Gold");
    const bolt = await product("hex-bolts", { material: "s-x1", thickness: 6 });
    await http().post(`/v1/catalog/suggestions/${value.id}/reject`).set(admin).send({ reason: "Use steel or copper." }).expect(204);
    expect(await stored(bolt.id)).toMatchObject({ specs: { thickness: 6 }, catalogNotice: "Use steel or copper.", incomplete: true, active: true });
    expect(await prisma.labelValue.count({ where: { key: "s-x1" } })).toBe(0);

    const merged = await pending("s-x2", "Steel!");
    const other = await product("hex-bolts", { material: "s-x2", thickness: 6 });
    await http().post(`/v1/catalog/suggestions/${merged.id}/merge`).set(admin).send({ into: "steel" }).expect(200);
    expect(((await stored(other.id)).specs as Specs).material).toBe("steel");
  });

  it("moving a catch-all product to another subgroup clears classNote", async () => {
    const odd = await product("other-hardware", {}, { classNote: "Anchor bolt", supplierId: other });
    const list = await http().get("/v1/catalog/suggestions").set(admin).expect(200);
    expect(list.body.fallbacks).toEqual([
      {
        product: { id: odd.id, name: expect.any(Object), classNote: "Anchor bolt" },
        supplier: { id: other, name: "Other" },
        subgroup: { id: "other-hardware", name: expect.objectContaining({ en: "Other hardware" }), path: expect.any(Array) },
      },
    ]);
    const moved = await http().post(`/v1/catalog/products/${odd.id}/move`).set(admin).send({ subgroupId: "hex-bolts" }).expect(200);
    expect(moved.body).toMatchObject({ subgroupId: "hex-bolts", classNote: null, incomplete: true, active: true });
    expect((await http().get("/v1/catalog/suggestions").set(admin).expect(200)).body.fallbacks).toEqual([]);

    const tile = await product("ceramic-porcelain", tileSpecs);
    const wall = await http().post(`/v1/catalog/products/${tile.id}/move`).set(admin).send({ subgroupId: "wall-tiles" }).expect(200);
    expect(wall.body.specs).toEqual({ material: "porcelain", finish: "matte", application: ["floor"], thickness: 8 });
    expect((await http().post(`/v1/catalog/products/${tile.id}/move`).set(admin).send({ subgroupId: "bolts" }).expect(422)).body.code).toBe("UNKNOWN_SUBGROUP");
    await http().post("/v1/catalog/products/nope/move").set(admin).send({ subgroupId: "hex-bolts" }).expect(404);
  });

  it("lists incomplete listed products with missing labels", async () => {
    const listed = await product("hex-bolts", { material: "steel" }, { incomplete: true });
    await product("hex-bolts", { material: "steel" }, { incomplete: true, active: false });
    await product("hex-bolts", { material: "steel", thickness: 6 });
    const res = await http().get("/v1/catalog/incomplete").set(admin).expect(200);
    expect(res.body).toEqual([
      { product: { id: listed.id, name: expect.any(Object), subgroupId: "hex-bolts" }, supplier: { id: mine, name: "Mine" }, missing: ["thickness"] },
    ]);
    expect((await http().get(`/v1/catalog/incomplete?supplierId=${other}`).set(admin).expect(200)).body).toEqual([]);
  });
});

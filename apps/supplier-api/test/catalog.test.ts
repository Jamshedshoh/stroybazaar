import { prisma } from "@stroybazaar/db";
import { signAccessToken } from "@stroybazaar/server";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app";
import { seedCatalog } from "./catalog-helpers";

const app = createApp();
const http = () => request(app);
const t = (en: string) => ({ en, ru: en, tj: en });

let mine: { id: string; token: string };
let other: { id: string; token: string };

beforeEach(async () => {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = current_schema() AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((x) => `"${x.tablename}"`).join(", ")} CASCADE`);
  await seedCatalog();
  const supplier = async (name: string, phone: string) => {
    const s = await prisma.supplier.create({ data: { name, status: "verified", location: t("Khujand"), phones: [], languages: ["ru"] } });
    const staff = await prisma.user.create({ data: { phone, memberships: { create: { supplierId: s.id } } } });
    return { id: s.id, token: (await signAccessToken(staff.id)).token };
  };
  mine = await supplier("Mine", "+992900000001");
  other = await supplier("Other", "+992900000002");
});

const as = (who: { token: string }) => ({ Authorization: `Bearer ${who.token}` });
const base = { name: t("Bolt M10"), attributes: t(""), price: 2, stock: 100 };
const bolt = { ...base, subgroupId: "hex-bolts", unitId: "piece", specs: { material: "steel", thickness: "12,5" } };
const create = (body: object, who = mine) => http().post("/v1/products").set(as(who)).send(body);
const patch = (id: string, body: object, who = mine) => http().patch(`/v1/products/${id}`).set(as(who)).send(body);

describe("classifying products", () => {
  it("browses categories, groups and subgroups, empty ones included, hidden ones left out and shortcuts resolved", async () => {
    const children = async (parentId?: string) =>
      (await http().get("/v1/catalog/nodes").query(parentId ? { parentId } : {}).set(as(mine)).expect(200)).body as {
        id: string;
        level: string;
        name: { en: string };
        fallback: boolean;
      }[];
    expect((await children()).map((n) => [n.id, n.level])).toEqual([
      ["building", "category"],
      ["floors", "category"],
      ["paint", "category"],
      ["hardware", "category"],
    ]);
    // The real levels, pass-through ones too: a supplier picks a subgroup, never a group.
    expect((await children("building")).map((n) => n.id)).toEqual(["cement", "building-other"]);
    expect((await children("cement")).map((n) => [n.id, n.level])).toEqual([["cements", "subgroup"]]);
    // A shortcut answers with where it points, under its own name.
    await prisma.catalogNode.update({ where: { id: "shortcut-cement" }, data: { name: t("Cement for anchors") } });
    const hardware = await children("hardware");
    expect(hardware.map((n) => [n.id, n.level])).toEqual([
      ["cement", "group"],
      ["bolts", "group"],
    ]);
    expect(hardware[0]!.name.en).toBe("Cement for anchors");
    expect((await children("bolts")).map((n) => [n.id, n.fallback])).toEqual([
      ["hex-bolts", false],
      ["other-hardware", true],
    ]);
    // Empty subgroups are offered (nothing is listed in the fixture); hidden ones are not.
    expect((await children("tiles")).map((n) => n.id)).toEqual(["ceramic-porcelain", "wall-tiles"]);
    await prisma.catalogNode.update({ where: { id: "wall-tiles" }, data: { hidden: true } });
    expect((await children("tiles")).map((n) => n.id)).toEqual(["ceramic-porcelain"]);
    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { hidden: true } });
    expect((await children("floors")).map((n) => n.id)).toEqual(["floors-other"]);
    await http().get("/v1/catalog/nodes").query({ parentId: "tiles" }).set(as(mine)).expect(404);
    await http().get("/v1/catalog/nodes").query({ parentId: "nowhere" }).set(as(mine)).expect(404);
    await http().get("/v1/catalog/nodes").expect(401);
  });

  it("searches subgroups and returns a subgroup's labels with approved values and only this supplier's pending ones", async () => {
    // Both subgroups of the Bolts group.
    const found = await http().get("/v1/catalog/subgroups").query({ search: "BOLT" }).set(as(mine)).expect(200);
    expect(found.body.map((x: { id: string }) => x.id)).toEqual(["hex-bolts", "other-hardware"]);
    expect(found.body[1]).toMatchObject({ fallback: true });

    for (const [supplierId, key] of [
      [mine.id, "s-mine1"],
      [other.id, "s-other1"],
    ] as const) {
      await prisma.labelValue.create({ data: { labelId: "material", key, name: t(key), status: "pending", suggestedBySupplierId: supplierId } });
    }
    const subgroup = await http().get("/v1/catalog/subgroups/hex-bolts").set(as(mine)).expect(200);
    expect(subgroup.body).toMatchObject({ id: "hex-bolts", name: expect.objectContaining({ en: "Hex bolts" }), fallback: false });
    expect(subgroup.body.path.map((n: { id: string }) => n.id)).toEqual(["hardware", "bolts", "hex-bolts"]);
    expect(subgroup.body.labels.map((l: { key: string }) => l.key)).toEqual(["material", "thickness"]);
    expect(subgroup.body.labels[0]).toMatchObject({
      key: "material",
      name: expect.objectContaining({ en: "Material" }),
      family: "P2",
      fieldType: "single",
      requirement: "required",
      allowSuggestions: true,
      filter: true,
      values: [
        { key: "steel", name: expect.objectContaining({ en: "Steel" }), status: "approved" },
        { key: "copper", name: expect.objectContaining({ en: "Copper" }), status: "approved" },
        { key: "s-mine1", name: t("s-mine1"), status: "pending" },
      ],
    });
    expect(subgroup.body.labels[1]).toMatchObject({ key: "thickness", fieldType: "number", unit: "mm", values: [] });

    await http().get("/v1/catalog/subgroups/nowhere").set(as(mine)).expect(404);
    await http().get("/v1/catalog/subgroups/bolts").set(as(mine)).expect(404);

    await prisma.sellUnit.update({ where: { id: "piece" }, data: { hidden: true } });
    const units = await http().get("/v1/units").set(as(mine)).expect(200);
    expect(units.body.map((u: { id: string }) => u.id)).toEqual(["bag", "t", "m2"]);
    expect(units.body[0]).toEqual({ id: "bag", name: expect.objectContaining({ en: "Bag" }), aliases: ["bag", "мешок", "халта"] });
  });

  it("creates a complete product as listed and an incomplete one as a draft", async () => {
    const listed = await create(bolt).expect(201);
    // "12,5" is a decimal comma, as Russian and Tajik write it.
    expect(listed.body).toMatchObject({
      active: true,
      incomplete: false,
      subgroupId: "hex-bolts",
      unitId: "piece",
      specs: { material: "steel", thickness: 12.5 },
      unit: expect.objectContaining({ en: "Piece" }),
      classNote: null,
      catalogNotice: null,
    });
    const draft = await create({ ...bolt, specs: { material: "steel" } }).expect(201);
    expect(draft.body).toMatchObject({ active: false, incomplete: true });
    expect((await create({ ...bolt, active: false }).expect(201)).body).toMatchObject({ active: false, incomplete: false });

    expect((await create({ ...bolt, subgroupId: undefined }).expect(422)).body.code).toBe("SUBGROUP_REQUIRED");
    expect((await create({ ...bolt, unitId: undefined }).expect(422)).body.code).toBe("UNIT_REQUIRED");
  });

  it("refuses to switch on an incomplete product with INCOMPLETE and the missing labels", async () => {
    const draft = (await create({ ...bolt, specs: { material: "steel" } }).expect(201)).body;
    const refused = await patch(draft.id, { active: true }).expect(422);
    expect(refused.body).toMatchObject({ code: "INCOMPLETE", details: { missing: ["thickness"] } });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: draft.id } })).active).toBe(false);

    const on = await patch(draft.id, { specs: { material: "steel", thickness: 10 }, active: true }).expect(200);
    expect(on.body).toMatchObject({ active: true, incomplete: false, specs: { material: "steel", thickness: 10 } });
  });

  it("an old listed product without a subgroup saves a price-only change and stays listed", async () => {
    const old = await prisma.product.create({
      data: { supplierId: mine.id, name: t("Old cement"), legacyUnit: t("bag"), attributes: t(""), price: 78, stock: 5 },
    });
    const priced = await patch(old.id, { price: 80 }).expect(200);
    expect(priced.body).toMatchObject({ active: true, price: 80, subgroupId: null, unit: t("bag") });
    // Forms send `active` with every save; an already listed product keeps it.
    expect((await patch(old.id, { price: 81, active: true }).expect(200)).body).toMatchObject({ active: true, price: 81 });

    // So does a listed product that became incomplete after an admin made a label required.
    const typed = (await create(bolt).expect(201)).body;
    await prisma.product.update({ where: { id: typed.id }, data: { incomplete: true } });
    expect((await patch(typed.id, { price: 3, active: true }).expect(200)).body).toMatchObject({ active: true, price: 3 });
  });

  it("editing specs of a listed product leaves it listed and marks it incomplete when required values are removed", async () => {
    const listed = (await create(bolt).expect(201)).body;
    await prisma.product.update({ where: { id: listed.id }, data: { catalogNotice: "Please add the thickness." } });
    const edited = await patch(listed.id, { specs: { material: "copper" } }).expect(200);
    expect(edited.body).toMatchObject({ active: true, incomplete: true, specs: { material: "copper" }, catalogNotice: null });
  });

  it("keeps a value an admin retired or took off the subgroup when the product is saved again", async () => {
    const listed = (await create(bolt).expect(201)).body;
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "material", key: "steel" } }, data: { status: "retired" } });
    // A unit-only change re-checks the stored specs: the retired steel stays, and so does the listing.
    expect((await patch(listed.id, { unitId: "t" }).expect(200)).body).toMatchObject({ active: true, unitId: "t", specs: { material: "steel" } });
    expect((await patch(listed.id, { specs: { material: "steel", thickness: 14 } }).expect(200)).body).toMatchObject({
      active: true,
      specs: { material: "steel", thickness: 14 },
    });
    // The same once an admin narrows the subgroup's list so it no longer offers steel.
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "material", key: "steel" } }, data: { status: "approved" } });
    await prisma.subgroupLabel.update({ where: { subgroupId_labelId: { subgroupId: "hex-bolts", labelId: "material" } }, data: { values: ["copper"] } });
    expect((await patch(listed.id, { classNote: null, specs: { material: "steel", thickness: 15 } }).expect(200)).body.specs).toEqual({ material: "steel", thickness: 15 });

    // Choosing it afresh is still refused, on a new product and on one that had another value.
    const refused = await create(bolt).expect(422);
    expect(refused.body).toMatchObject({ code: "INVALID_SPECS", details: { problems: [{ label: "material", code: "UNKNOWN_VALUE" }] } });
    const copper = (await create({ ...bolt, specs: { material: "copper", thickness: 10 } }).expect(201)).body;
    expect((await patch(copper.id, { specs: { material: "steel", thickness: 10 } }).expect(422)).body.code).toBe("INVALID_SPECS");
  });

  it("changing the subgroup drops values of labels the new subgroup lacks", async () => {
    const specs = { material: "porcelain", application: ["floor"], slip: "r10", thickness: 8, frost: true, finish: "matte" };
    const tile = (await create({ ...base, subgroupId: "ceramic-porcelain", unitId: "m2", specs }).expect(201)).body;
    expect(tile).toMatchObject({ active: true, incomplete: false, specs });
    const moved = await patch(tile.id, { subgroupId: "wall-tiles" }).expect(200);
    expect(moved.body.subgroupId).toBe("wall-tiles");
    expect(moved.body.specs).toEqual({ material: "porcelain", application: ["floor"], thickness: 8, finish: "matte" });
  });

  it("moving a product to another subgroup keeps shared values and recomputes incomplete", async () => {
    const wall = (await create({ ...base, subgroupId: "wall-tiles", unitId: "m2", specs: { material: "porcelain", finish: "glossy", thickness: 8 } }).expect(201)).body;
    expect(wall).toMatchObject({ active: true, incomplete: false });
    // Ceramic & porcelain offers only matte and polished finishes, and requires one: glossy goes, and it waits for a finish.
    const moved = await patch(wall.id, { subgroupId: "ceramic-porcelain" }).expect(200);
    expect(moved.body).toMatchObject({ subgroupId: "ceramic-porcelain", active: true, incomplete: true, specs: { material: "porcelain", thickness: 8 } });
    expect((await patch(wall.id, { active: true, specs: { ...moved.body.specs, finish: "matte" } }).expect(200)).body).toMatchObject({ incomplete: false });
  });

  it("a suggestion becomes a pending value used by the product and is offered to no other supplier", async () => {
    const created = await create({ ...bolt, specs: { thickness: 8 }, suggestions: [{ label: "material", text: " Titanium " }] }).expect(201);
    const key = created.body.specs.material as string;
    expect(key).toMatch(/^s-[a-z0-9]+$/);
    expect(created.body).toMatchObject({ active: true, incomplete: false });
    expect(await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "material", key } } })).toMatchObject({
      name: t("Titanium"),
      status: "pending",
      suggestedBySupplierId: mine.id,
    });

    // Suggesting the same text again reuses it; an approved value's name picks that value.
    const again = await create({ ...bolt, specs: { thickness: 8 }, suggestions: [{ label: "material", text: "titanium" }] }).expect(201);
    expect(again.body.specs.material).toBe(key);
    const steel = await create({ ...bolt, specs: { thickness: 8 }, suggestions: [{ label: "material", text: "СТАЛЬ" }] }).expect(201);
    expect(steel.body.specs.material).toBe("steel");
    expect(await prisma.labelValue.count({ where: { status: "pending" } })).toBe(1);

    const mineSees = await http().get("/v1/catalog/subgroups/hex-bolts").set(as(mine)).expect(200);
    expect(mineSees.body.labels[0].values.map((v: { key: string }) => v.key)).toContain(key);
    const otherSees = await http().get("/v1/catalog/subgroups/hex-bolts").set(as(other)).expect(200);
    expect(otherSees.body.labels[0].values.map((v: { key: string }) => v.key)).not.toContain(key);
    const refused = await create({ ...bolt, specs: { material: key, thickness: 8 } }, other).expect(422);
    expect(refused.body).toMatchObject({ code: "INVALID_SPECS", details: { problems: [{ label: "material", code: "UNKNOWN_VALUE" }] } });
  });

  it("the catch-all subgroup needs a classNote", async () => {
    const other = { ...base, subgroupId: "other-hardware", unitId: "piece", specs: {} };
    expect((await create(other).expect(422)).body.code).toBe("CLASS_NOTE_REQUIRED");
    expect((await create({ ...other, classNote: "  " }).expect(422)).body.code).toBe("CLASS_NOTE_REQUIRED");
    const noted = await create({ ...other, classNote: " Anchor bolts " }).expect(201);
    expect(noted.body).toMatchObject({ classNote: "Anchor bolts", active: true });
    // Moving to a regular subgroup drops the note.
    expect((await patch(noted.body.id, { subgroupId: "hex-bolts", specs: bolt.specs }).expect(200)).body.classNote).toBeNull();
  });

  it("rejects unknown subgroups, units, labels and values with 422 and the problems", async () => {
    for (const subgroupId of ["nowhere", "bolts", "shortcut-cement"]) {
      expect((await create({ ...bolt, subgroupId }).expect(422)).body.code, subgroupId).toBe("UNKNOWN_SUBGROUP");
    }
    expect((await create({ ...bolt, unitId: "barrel" }).expect(422)).body.code).toBe("UNKNOWN_UNIT");
    const specs = await create({ ...bolt, specs: { colour: "red", material: "gold", thickness: "abc" } }).expect(422);
    expect(specs.body).toMatchObject({
      code: "INVALID_SPECS",
      details: {
        problems: [
          { label: "colour", code: "UNKNOWN_LABEL" },
          { label: "material", code: "UNKNOWN_VALUE" },
          { label: "thickness", code: "WRONG_TYPE" },
        ],
      },
    });
    const suggestion = await create({ ...bolt, suggestions: [{ label: "thickness", text: "thick" }] }).expect(422);
    expect(suggestion.body.details.problems).toEqual([{ label: "thickness", code: "WRONG_TYPE" }]);
    expect(await prisma.product.count()).toBe(0);
    expect(await prisma.labelValue.count({ where: { status: "pending" } })).toBe(0);
  });
});

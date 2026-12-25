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
const bolt = { ...base, productTypeId: "hex-bolt", unitId: "piece", specs: { material: "steel", thickness: "12,5" } };
const create = (body: object, who = mine) => http().post("/v1/products").set(as(who)).send(body);
const patch = (id: string, body: object, who = mine) => http().patch(`/v1/products/${id}`).set(as(who)).send(body);

describe("classifying products", () => {
  it("searches types and returns a type's labels with approved values and only this supplier's pending ones", async () => {
    const found = await http().get("/v1/catalog/types").query({ search: "BOLT" }).set(as(mine)).expect(200);
    expect(found.body.map((x: { id: string }) => x.id)).toEqual(["hex-bolt"]);

    for (const [supplierId, key] of [
      [mine.id, "s-mine1"],
      [other.id, "s-other1"],
    ] as const) {
      await prisma.labelValue.create({ data: { labelId: "material", key, name: t(key), status: "pending", suggestedBySupplierId: supplierId } });
    }
    const type = await http().get("/v1/catalog/types/hex-bolt").set(as(mine)).expect(200);
    expect(type.body).toMatchObject({ id: "hex-bolt", name: expect.objectContaining({ en: "Hex head bolt" }), fallback: false });
    expect(type.body.path.map((n: { id: string }) => n.id)).toEqual(["industrial", "hardware", "bolts", "hex-bolts", "hex-bolt"]);
    expect(type.body.labels.map((l: { key: string }) => l.key)).toEqual(["material", "thickness"]);
    expect(type.body.labels[0]).toMatchObject({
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
    expect(type.body.labels[1]).toMatchObject({ key: "thickness", fieldType: "number", unit: "mm", values: [] });

    await http().get("/v1/catalog/types/nowhere").set(as(mine)).expect(404);
    await http().get("/v1/catalog/types/bolts").set(as(mine)).expect(404);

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
      productTypeId: "hex-bolt",
      unitId: "piece",
      specs: { material: "steel", thickness: 12.5 },
      unit: expect.objectContaining({ en: "Piece" }),
      typeNote: null,
      catalogNotice: null,
    });
    const draft = await create({ ...bolt, specs: { material: "steel" } }).expect(201);
    expect(draft.body).toMatchObject({ active: false, incomplete: true });
    expect((await create({ ...bolt, active: false }).expect(201)).body).toMatchObject({ active: false, incomplete: false });

    expect((await create({ ...bolt, productTypeId: undefined }).expect(422)).body.code).toBe("PRODUCT_TYPE_REQUIRED");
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

  it("an old listed product without a type saves a price-only change and stays listed", async () => {
    const old = await prisma.product.create({
      data: { supplierId: mine.id, name: t("Old cement"), legacyUnit: t("bag"), attributes: t(""), price: 78, stock: 5 },
    });
    const priced = await patch(old.id, { price: 80 }).expect(200);
    expect(priced.body).toMatchObject({ active: true, price: 80, productTypeId: null, unit: t("bag") });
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

  it("keeps a value an admin retired or took off the type when the product is saved again", async () => {
    const listed = (await create(bolt).expect(201)).body;
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "material", key: "steel" } }, data: { status: "retired" } });
    // A unit-only change re-checks the stored specs: the retired steel stays, and so does the listing.
    expect((await patch(listed.id, { unitId: "t" }).expect(200)).body).toMatchObject({ active: true, unitId: "t", specs: { material: "steel" } });
    expect((await patch(listed.id, { specs: { material: "steel", thickness: 14 } }).expect(200)).body).toMatchObject({
      active: true,
      specs: { material: "steel", thickness: 14 },
    });
    // The same once an admin narrows the type's list so it no longer offers steel.
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "material", key: "steel" } }, data: { status: "approved" } });
    await prisma.productTypeLabel.update({ where: { productTypeId_labelId: { productTypeId: "hex-bolt", labelId: "material" } }, data: { values: ["copper"] } });
    expect((await patch(listed.id, { typeNote: null, specs: { material: "steel", thickness: 15 } }).expect(200)).body.specs).toEqual({ material: "steel", thickness: 15 });

    // Choosing it afresh is still refused, on a new product and on one that had another value.
    const refused = await create(bolt).expect(422);
    expect(refused.body).toMatchObject({ code: "INVALID_SPECS", details: { problems: [{ label: "material", code: "UNKNOWN_VALUE" }] } });
    const copper = (await create({ ...bolt, specs: { material: "copper", thickness: 10 } }).expect(201)).body;
    expect((await patch(copper.id, { specs: { material: "steel", thickness: 10 } }).expect(422)).body.code).toBe("INVALID_SPECS");
  });

  it("changing the type drops values of labels the new type lacks", async () => {
    const specs = { material: "porcelain", application: ["floor"], slip: "r10", thickness: 8, frost: true, finish: "matte" };
    const tile = (await create({ ...base, productTypeId: "porcelain-floor-tile", unitId: "m2", specs }).expect(201)).body;
    expect(tile).toMatchObject({ active: true, incomplete: false, specs });
    const moved = await patch(tile.id, { productTypeId: "ceramic-wall-tile" }).expect(200);
    expect(moved.body.productTypeId).toBe("ceramic-wall-tile");
    expect(moved.body.specs).toEqual({ material: "porcelain", application: ["floor"], thickness: 8, finish: "matte" });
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

    const mineSees = await http().get("/v1/catalog/types/hex-bolt").set(as(mine)).expect(200);
    expect(mineSees.body.labels[0].values.map((v: { key: string }) => v.key)).toContain(key);
    const otherSees = await http().get("/v1/catalog/types/hex-bolt").set(as(other)).expect(200);
    expect(otherSees.body.labels[0].values.map((v: { key: string }) => v.key)).not.toContain(key);
    const refused = await create({ ...bolt, specs: { material: key, thickness: 8 } }, other).expect(422);
    expect(refused.body).toMatchObject({ code: "INVALID_SPECS", details: { problems: [{ label: "material", code: "UNKNOWN_VALUE" }] } });
  });

  it("a fallback type needs a typeNote", async () => {
    const other = { ...base, productTypeId: "other-hardware", unitId: "piece", specs: {} };
    expect((await create(other).expect(422)).body.code).toBe("TYPE_NOTE_REQUIRED");
    expect((await create({ ...other, typeNote: "  " }).expect(422)).body.code).toBe("TYPE_NOTE_REQUIRED");
    const noted = await create({ ...other, typeNote: " Anchor bolts " }).expect(201);
    expect(noted.body).toMatchObject({ typeNote: "Anchor bolts", active: true });
    // Moving to a regular type drops the note.
    expect((await patch(noted.body.id, { productTypeId: "hex-bolt", specs: bolt.specs }).expect(200)).body.typeNote).toBeNull();
  });

  it("rejects unknown types, units, labels and values with 422 and the problems", async () => {
    for (const productTypeId of ["nowhere", "bolts", "shortcut-cement"]) {
      expect((await create({ ...bolt, productTypeId }).expect(422)).body.code, productTypeId).toBe("UNKNOWN_PRODUCT_TYPE");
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

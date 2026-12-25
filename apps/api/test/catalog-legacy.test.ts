// Products from before the catalog: the import gives them a subgroup and a selling unit.
import { resolve } from "node:path";
import { importCatalog, prisma } from "@stroybazaar/db";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./helpers";

const FIXTURE = resolve(import.meta.dirname, "../../../packages/db/catalog-fixture");
const t = (en: string, ru = en, tj = en) => ({ en, ru, tj });
const importFixture = () => importCatalog(prisma, { dir: FIXTURE, batches: "all" });

beforeEach(resetDatabase);

async function oldProducts() {
  const supplier = await prisma.supplier.create({
    data: { name: "Old Yard", status: "verified", location: t("Khujand"), phones: ["+992 1"], languages: ["ru"] },
  });
  const make = (legacyCategoryId: string, name: string, legacyUnit: { en: string; ru: string; tj: string }, active = true) =>
    prisma.product.create({
      data: { supplierId: supplier.id, legacyCategoryId, name: t(name), legacyUnit, attributes: t(""), price: 10, stock: 1, active },
    });
  return {
    cement: await make("cement", "Portland cement M400", t(" Bag ", "мешок", "халта")),
    tile: await make("tiles", "Ceramic tile 60x60", t("m²", "м²", "м²")),
    paint: await make("paint", "Wall paint, 10 L", t("item", "шт.", "дона"), false),
    bucket: await make("paint", "Primer", t("Bucket 20 L", "Ведро 20 л", "Сатил 20 л")),
    bucket2: await make("paint", "Enamel", t("bucket 20 l", "ведро 20 л", "сатил 20 л")),
    lost: await make("nowhere", "Mystery item", t("piece", "шт.", "дона")),
  };
}

const reload = (id: string) => prisma.product.findUniqueOrThrow({ where: { id } });

describe("moving pre-catalog products into the catalog", () => {
  it("maps legacy cement products to cements and others to their category's catch-all subgroup with a classNote", async () => {
    const old = await oldProducts();
    const result = await importFixture();

    expect(await reload(old.cement.id)).toMatchObject({ subgroupId: "cements", classNote: null });
    expect(await reload(old.tile.id)).toMatchObject({ subgroupId: "other-floors", classNote: "Ceramic tile 60x60" });
    expect(await reload(old.paint.id)).toMatchObject({ subgroupId: "other-paint", classNote: "Wall paint, 10 L" });
    // An id the catalog has no node for waits for a later import.
    expect(await reload(old.lost.id)).toMatchObject({ subgroupId: null, classNote: null });
    expect(result.legacy.products).toBe(5);
  });

  it("puts a product whose old id names a subgroup straight into it", async () => {
    const supplier = await prisma.supplier.create({ data: { name: "Yard", status: "verified", location: t("Town"), phones: [], languages: ["ru"] } });
    const wall = await prisma.product.create({
      data: { supplierId: supplier.id, legacyCategoryId: "wall-tiles", name: t("Wall tile 20x30"), attributes: t(""), price: 5, stock: 1 },
    });
    await importFixture();
    expect(await reload(wall.id)).toMatchObject({ subgroupId: "wall-tiles", classNote: null });
  });

  it("maps legacy units by alias and creates a review-flagged unit for unknown text", async () => {
    const old = await oldProducts();
    const result = await importFixture();

    expect((await reload(old.cement.id)).unitId).toBe("bag");
    expect((await reload(old.tile.id)).unitId).toBe("m2");
    // Matched by its Russian text when the English one is unknown.
    expect((await reload(old.paint.id)).unitId).toBe("piece");
    expect((await reload(old.lost.id)).unitId).toBe("piece");

    const bucket = await reload(old.bucket.id);
    expect(bucket.unitId).not.toBeNull();
    expect((await reload(old.bucket2.id)).unitId).toBe(bucket.unitId);
    const unit = await prisma.sellUnit.findUniqueOrThrow({ where: { id: bucket.unitId! } });
    expect(unit).toMatchObject({ name: t("Bucket 20 L", "Ведро 20 л", "Сатил 20 л"), needsReview: ["en", "ru", "tj"], imported: false });
    expect(unit.aliases).toEqual(expect.arrayContaining(["bucket 20 l", "ведро 20 л"]));
    expect(await prisma.sellUnit.count()).toBe(5);
    expect(result.legacy.units).toBe(6);
  });

  it("running the import twice changes nothing more", async () => {
    await oldProducts();
    await importFixture();
    const snapshot = async () => ({
      products: await prisma.product.findMany({ orderBy: { id: "asc" } }),
      units: await prisma.sellUnit.findMany({ orderBy: { id: "asc" } }),
    });
    const before = await snapshot();

    const again = await importFixture();

    expect(again.added).toEqual({ nodes: 0, labels: 0, values: 0, units: 0, subgroupLabels: 0 });
    expect(again.legacy).toEqual({ products: 0, units: 0 });
    expect(await snapshot()).toEqual(before);
  });

  it("listed legacy products stay listed and are marked incomplete", async () => {
    const old = await oldProducts();
    await importFixture();

    // Cements require a grade the old product never had.
    expect(await reload(old.cement.id)).toMatchObject({ active: true, incomplete: true });
    // The catch-all subgroup requires nothing.
    expect(await reload(old.tile.id)).toMatchObject({ active: true, incomplete: false });
    expect(await reload(old.paint.id)).toMatchObject({ active: false, incomplete: false });
  });
});

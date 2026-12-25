import { resolve } from "node:path";
import { importCatalog, prisma } from "@stroybazaar/db";

/** The small test catalog (packages/db/catalog-fixture), every batch. */
export const CATALOG_FIXTURE = resolve(import.meta.dirname, "../../../packages/db/catalog-fixture");

export async function seedCatalog() {
  await importCatalog(prisma, { dir: CATALOG_FIXTURE, batches: "all" });
}

const t = (en: string) => ({ en, ru: `${en} (ru)`, tj: `${en} (tj)` });

/**
 * The fixture catalog plus listed products of its types: two cement products sold in different
 * units, three tiles, a steel bolt and a bolt with a supplier's pending material, all from verified
 * suppliers in Dushanbe (D) or Khujand (K), and one bolt from a suspended supplier (never listed).
 */
export async function seedCatalogProducts() {
  await seedCatalog();
  const supplier = (name: string, status: "verified" | "suspended", cities: ("dushanbe" | "khujand")[]) =>
    prisma.supplier.create({ data: { name, status, location: t("Town"), phones: ["+992 5"], languages: ["ru"], cities } });
  const D = await supplier("Dushanbe Yard", "verified", ["dushanbe"]);
  const K = await supplier("Khujand Yard", "verified", ["khujand"]);
  const S = await supplier("Closed Yard", "suspended", ["dushanbe"]);

  const basalt = await prisma.labelValue.create({
    data: { labelId: "material", key: "s-basalt1", name: { en: "Basalt", ru: "Basalt", tj: "Basalt" }, status: "pending", suggestedBySupplierId: D.id },
  });

  const product = (supplierId: string, name: string, productTypeId: string, unitId: string, specs: object, price = 100) =>
    prisma.product.create({
      data: { supplierId, name: t(name), unit: t("old unit"), attributes: t(""), price, stock: 10, productTypeId, unitId, specs },
    });
  return {
    suppliers: { D, K, S },
    basalt,
    cementBag: await product(D.id, "Cement bag", "portland-cement", "bag", { grade: "m400" }, 78),
    cementTon: await product(K.id, "Cement ton", "portland-cement", "t", { grade: "m500" }, 1500),
    tileMatteFloor: await product(D.id, "Tile A", "porcelain-floor-tile", "m2", { finish: "matte", application: ["floor"], slip: "r10", thickness: 8, frost: true }, 90),
    tilePolishedWall: await product(D.id, "Tile B", "porcelain-floor-tile", "m2", { finish: "polished", application: ["wall"], thickness: 10 }, 120),
    tileMatteBoth: await product(K.id, "Tile C", "porcelain-floor-tile", "m2", { finish: "matte", application: ["floor", "wall"], thickness: 12 }, 150),
    boltSteel: await product(D.id, "Bolt steel", "hex-bolt", "piece", { material: "steel", thickness: 6 }, 2),
    boltBasalt: await product(D.id, "Bolt grey", "hex-bolt", "piece", { material: "s-basalt1", thickness: 8 }, 3),
    boltSuspended: await product(S.id, "Bolt closed", "hex-bolt", "piece", { material: "steel", thickness: 6 }, 2),
  };
}

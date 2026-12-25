// The demo data (`pnpm db:demo`, and the seed on an empty database): listed, complete products in every
// catalog category, sold in both Dushanbe and Khujand, added without duplicates however often it runs.
import { resolve } from "node:path";
import { addDemoData, importCatalog, prisma } from "@stroybazaar/db";
import { listedProductWhere, missingFor, subgroupLabels } from "@stroybazaar/server";
import { checkSpecs } from "@stroybazaar/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./helpers";

const CATALOG = resolve(import.meta.dirname, "../../../packages/db/catalog");
const importBatches = (batches: number[] | "all") => importCatalog(prisma, { dir: CATALOG, batches });

beforeEach(resetDatabase);

/**
 * The imported categories without a listed product a buyer in `city` can order: complete (no
 * required spec missing) and with specs its subgroup accepts.
 */
async function uncovered(city: "dushanbe" | "khujand"): Promise<string[]> {
  const categories = await prisma.catalogNode.findMany({ where: { level: "category" }, select: { id: true } });
  const products = await prisma.product.findMany({ where: { ...listedProductWhere(city), incomplete: false }, include: { subgroup: true } });
  const covered = new Set<string>();
  for (const product of products) {
    if (!product.subgroup || (await missingFor(product)).length) continue;
    const fields = (await subgroupLabels(product.subgroup.id)).map((r) => r.field);
    if (checkSpecs(fields, product.specs as Record<string, unknown>).problems.length) continue;
    covered.add(product.subgroup.ancestorIds[0]!);
  }
  return categories.map((c) => c.id).filter((id) => !covered.has(id));
}

describe("demo data", () => {
  it("lists a complete product in every category for buyers in Dushanbe and in Khujand", async () => {
    await importBatches("all");
    const result = await addDemoData(prisma);

    expect(result.skipped).toBe(0);
    expect(result.suppliers).toBeGreaterThanOrEqual(8);
    expect(result.suppliers).toBeLessThanOrEqual(10);
    expect(await uncovered("dushanbe")).toEqual([]);
    expect(await uncovered("khujand")).toEqual([]);
    expect(await prisma.product.count({ where: { incomplete: true } })).toBe(0);
  }, 120_000);

  it("covers the batch-1 categories when only batch 1 is imported, and adds the rest once the other batches are", async () => {
    await importBatches([1]);
    const first = await addDemoData(prisma);
    expect(first.products).toBeGreaterThan(0);
    expect(first.skipped).toBeGreaterThan(0);
    expect(await uncovered("dushanbe")).toEqual([]);
    expect(await uncovered("khujand")).toEqual([]);

    await importBatches("all");
    const second = await addDemoData(prisma);
    expect(second).toEqual({ suppliers: 0, products: first.skipped, skipped: 0 });
  }, 120_000);

  it("adds nothing on a second run", async () => {
    await importBatches("all");
    const first = await addDemoData(prisma);
    const counts = { suppliers: await prisma.supplier.count(), products: await prisma.product.count() };

    expect(await addDemoData(prisma)).toEqual({ suppliers: 0, products: 0, skipped: 0 });
    expect({ suppliers: await prisma.supplier.count(), products: await prisma.product.count() }).toEqual(counts);
    expect(counts).toEqual({ suppliers: first.suppliers, products: first.products });
  }, 120_000);
});

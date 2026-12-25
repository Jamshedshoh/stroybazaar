import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { importCatalog, prisma } from "@stroybazaar/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetDatabase } from "./helpers";

const FIXTURE = resolve(import.meta.dirname, "../../../packages/db/catalog-fixture");
const temps: string[] = [];

/** A copy of the fixture to break, with `edit(files)` applied. */
function brokenCopy(edit: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), "catalog-"));
  temps.push(dir);
  cpSync(FIXTURE, dir, { recursive: true });
  edit(dir);
  return dir;
}
const patch = (dir: string, file: string, from: string, to: string) => {
  const path = join(dir, file);
  const text = readFileSync(path, "utf8");
  if (!text.includes(from)) throw new Error(`fixture text not found: ${from}`);
  writeFileSync(path, text.replace(from, to));
};

beforeEach(resetDatabase);
afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("importCatalog", () => {
  it("imports the fixture: 5 levels, ancestorIds root-first, merged type labels with overrides", async () => {
    const result = await importCatalog(prisma, { dir: FIXTURE });
    expect(result.added.units).toBe(4);
    expect(result.added.labels).toBe(8);

    const tile = await prisma.catalogNode.findUniqueOrThrow({ where: { id: "porcelain-floor-tile" } });
    expect(tile).toMatchObject({
      level: "productType",
      parentId: "ceramic-porcelain",
      ancestorIds: ["home", "floors", "tiles", "ceramic-porcelain"],
      imported: true,
      needsReview: ["tj"],
    });
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "cement-all" } })).passThrough).toBe(true);
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "other-floors" } })).fallback).toBe(true);
    expect(await prisma.catalogNode.findUniqueOrThrow({ where: { id: "shortcut-cement" } })).toMatchObject({
      level: "group",
      parentId: "hardware",
      linkToId: "cement",
    });
    // A file without `review` flags nothing.
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "hex-bolt" } })).needsReview).toEqual([]);

    // Category, group and own labels merge in that order; the type's own entry for `thickness` overrides the group's.
    const labels = await prisma.productTypeLabel.findMany({ where: { productTypeId: "porcelain-floor-tile" }, orderBy: { sortOrder: "asc" } });
    expect(labels.map((l) => l.labelId)).toEqual(["material", "application", "thickness", "finish", "slip", "frost"]);
    expect(labels.find((l) => l.labelId === "thickness")).toMatchObject({ requirement: "required", filter: true });
    expect(labels.find((l) => l.labelId === "material")).toMatchObject({ requirement: "recommended", values: ["porcelain"], filter: false });
    expect(labels.find((l) => l.labelId === "slip")).toMatchObject({ requirement: "conditional", conditionLabel: "application", conditionValue: "floor" });
    expect(labels.find((l) => l.labelId === "frost")).toMatchObject({ requirement: "optional", shownOnPage: true, values: [] });

    const steel = await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "material", key: "steel" } } });
    expect(steel).toMatchObject({ status: "approved", imported: true, name: { en: "Steel", ru: "Сталь", tj: "Пӯлод" } });
  });

  it("a second import adds nothing and keeps an admin rename, a hidden node and a retired value", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    await prisma.catalogNode.update({ where: { id: "tiles" }, data: { name: { en: "Tiles!", ru: "Плитка!", tj: "Сафол!" }, needsReview: [] } });
    await prisma.catalogNode.update({ where: { id: "hex-bolts" }, data: { hidden: true } });
    await prisma.labelValue.update({ where: { labelId_key: { labelId: "finish", key: "glossy" } }, data: { status: "retired" } });
    await prisma.productTypeLabel.update({
      where: { productTypeId_labelId: { productTypeId: "portland-cement", labelId: "series" } },
      data: { requirement: "required" },
    });

    const again = await importCatalog(prisma, { dir: FIXTURE });
    expect(again.added).toEqual({ nodes: 0, labels: 0, values: 0, units: 0, typeLabels: 0 });
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "tiles" } })).name).toEqual({ en: "Tiles!", ru: "Плитка!", tj: "Сафол!" });
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "hex-bolts" } })).hidden).toBe(true);
    expect((await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "finish", key: "glossy" } } })).status).toBe("retired");
    expect(
      (await prisma.productTypeLabel.findUniqueOrThrow({ where: { productTypeId_labelId: { productTypeId: "portland-cement", labelId: "series" } } }))
        .requirement,
    ).toBe("required");
  });

  it("an admin-removed type label is not brought back", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    await prisma.productTypeLabel.delete({ where: { productTypeId_labelId: { productTypeId: "portland-cement", labelId: "series" } } });
    await importCatalog(prisma, { dir: FIXTURE });
    expect(await prisma.productTypeLabel.count({ where: { productTypeId: "portland-cement", labelId: "series" } })).toBe(0);
  });

  it("an entry added to the files later is inserted on the next import", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    const dir = brokenCopy((d) =>
      patch(
        d,
        "floors.yaml",
        "          - { key: ceramic-wall-tile,",
        "          - { key: mosaic-tile, n: [Mosaic tile, Мозаика, Мозаика] }\n          - { key: ceramic-wall-tile,",
      ),
    );
    const result = await importCatalog(prisma, { dir });
    expect(result.added.nodes).toBe(1);
    expect(await prisma.catalogNode.findUniqueOrThrow({ where: { id: "mosaic-tile" } })).toMatchObject({
      ancestorIds: ["home", "floors", "tiles", "ceramic-porcelain"],
    });
    // It inherits the category and group labels.
    expect(await prisma.productTypeLabel.count({ where: { productTypeId: "mosaic-tile" } })).toBe(3);
  });

  it("a category file whose batch is not approved is skipped", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    expect(await prisma.catalogNode.count({ where: { id: { in: ["paint", "wall-paint"] } } })).toBe(0);
    await importCatalog(prisma, { dir: FIXTURE, batches: "all" });
    expect(await prisma.catalogNode.count({ where: { id: { in: ["paint", "wall-paint"] } } })).toBe(2);
  });

  it.each([
    ["a missing level", "building.yaml", "        pass: true\n        types:\n          - key: portland-cement", "        pass: true\n        groups:\n          - key: portland-cement", /types/],
    ["a duplicate key", "floors.yaml", "key: ceramic-wall-tile", "key: porcelain-floor-tile", /duplicate key "porcelain-floor-tile"/],
    ["an unknown label value", "floors.yaml", "values: [matte, polished]", "values: [matte, satin]", /unknown value "satin"/],
    ["an unknown label", "building.yaml", "label: series", "label: colour", /unknown label "colour"/],
    ["a condition on a label the type lacks", "floors.yaml", "when: { label: application", "when: { label: grade", /condition/],
    ["a shortcut to an unknown node", "hardware.yaml", "shortcut: cement,", "shortcut: nowhere,", /shortcut/],
    ["an empty language", "floors.yaml", "[Tile, Плитка, Сафол]", "[Tile, Плитка, '']", /empty/],
    ["a bad key", "floors.yaml", "key: tiles", "key: Tiles_1", /key/],
  ])("rejects a file with %s and writes nothing", async (_case, file, from, to, message) => {
    const dir = brokenCopy((d) => patch(d, file, from, to));
    await expect(importCatalog(prisma, { dir })).rejects.toThrow(message);
    expect(await prisma.catalogNode.count()).toBe(0);
    expect(await prisma.label.count()).toBe(0);
  });

  it("rejects a shortcut cycle", async () => {
    const dir = brokenCopy((d) =>
      patch(d, "building.yaml", "  - key: building-other\n", "  - { shortcut: shortcut-cement, key: shortcut-back, n: [Back, Назад, Ақиб] }\n  - key: building-other\n"),
    );
    // shortcut-back → shortcut-cement → cement: a shortcut may not point at another shortcut.
    await expect(importCatalog(prisma, { dir })).rejects.toThrow(/shortcut/);
  });
});

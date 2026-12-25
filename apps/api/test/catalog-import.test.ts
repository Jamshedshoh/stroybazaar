import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { importCatalog, prisma, readCatalog } from "@stroybazaar/db";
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
  it("imports the fixture: 3 levels, categories as roots in order.yaml's order, ancestorIds root-first, merged subgroup labels with overrides", async () => {
    const result = await importCatalog(prisma, { dir: FIXTURE });
    expect(result.added.units).toBe(4);
    expect(result.added.labels).toBe(9);

    const tile = await prisma.catalogNode.findUniqueOrThrow({ where: { id: "ceramic-porcelain" } });
    expect(tile).toMatchObject({
      level: "subgroup",
      parentId: "tiles",
      ancestorIds: ["floors", "tiles"],
      imported: true,
      needsReview: ["tj"],
    });
    const categories = await prisma.catalogNode.findMany({ where: { level: "category" }, orderBy: { sortOrder: "asc" } });
    expect(categories.map((c) => [c.id, c.parentId, c.ancestorIds, c.sortOrder])).toEqual([
      ["building", null, [], 0],
      ["floors", null, [], 1],
      ["hardware", null, [], 3],
    ]);
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "cements" } })).passThrough).toBe(true);
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "other-floors" } })).fallback).toBe(true);
    expect(await prisma.catalogNode.findUniqueOrThrow({ where: { id: "shortcut-cement" } })).toMatchObject({
      level: "group",
      parentId: "hardware",
      linkToId: "cement",
    });
    // A file without `review` flags nothing.
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "hex-bolts" } })).needsReview).toEqual([]);

    // Category, group and own labels merge in that order; the subgroup's own entry for `thickness` overrides the group's.
    const labels = await prisma.subgroupLabel.findMany({ where: { subgroupId: "ceramic-porcelain" }, orderBy: { sortOrder: "asc" } });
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
    await prisma.subgroupLabel.update({
      where: { subgroupId_labelId: { subgroupId: "cements", labelId: "series" } },
      data: { requirement: "required" },
    });

    const again = await importCatalog(prisma, { dir: FIXTURE });
    expect(again.added).toEqual({ nodes: 0, labels: 0, values: 0, units: 0, subgroupLabels: 0 });
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "tiles" } })).name).toEqual({ en: "Tiles!", ru: "Плитка!", tj: "Сафол!" });
    expect((await prisma.catalogNode.findUniqueOrThrow({ where: { id: "hex-bolts" } })).hidden).toBe(true);
    expect((await prisma.labelValue.findUniqueOrThrow({ where: { labelId_key: { labelId: "finish", key: "glossy" } } })).status).toBe("retired");
    expect(
      (await prisma.subgroupLabel.findUniqueOrThrow({ where: { subgroupId_labelId: { subgroupId: "cements", labelId: "series" } } }))
        .requirement,
    ).toBe("required");
  });

  it("an admin-removed subgroup label is not brought back", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    await prisma.subgroupLabel.delete({ where: { subgroupId_labelId: { subgroupId: "cements", labelId: "series" } } });
    await importCatalog(prisma, { dir: FIXTURE });
    expect(await prisma.subgroupLabel.count({ where: { subgroupId: "cements", labelId: "series" } })).toBe(0);
  });

  it("an entry added to the files later is inserted on the next import", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    const dir = brokenCopy((d) =>
      patch(
        d,
        "floors.yaml",
        "      - { key: wall-tiles,",
        "      - { key: mosaic-tile, n: [Mosaic tile, Мозаика, Мозаика] }\n      - { key: wall-tiles,",
      ),
    );
    const result = await importCatalog(prisma, { dir });
    expect(result.added).toMatchObject({ nodes: 1, subgroupLabels: 3 });
    expect(await prisma.catalogNode.findUniqueOrThrow({ where: { id: "mosaic-tile" } })).toMatchObject({
      level: "subgroup",
      ancestorIds: ["floors", "tiles"],
    });
    // It inherits the category and group labels.
    expect(await prisma.subgroupLabel.count({ where: { subgroupId: "mosaic-tile" } })).toBe(3);
  });

  it("a category file whose batch is not approved is skipped", async () => {
    await importCatalog(prisma, { dir: FIXTURE });
    expect(await prisma.catalogNode.count({ where: { id: { in: ["paint", "wall-paint"] } } })).toBe(0);
    await importCatalog(prisma, { dir: FIXTURE, batches: "all" });
    expect(await prisma.catalogNode.count({ where: { id: { in: ["paint", "wall-paint"] } } })).toBe(2);
  });

  it.each([
    ["a fourth level", "building.yaml", "        pass: true\n        labels:", "        pass: true\n        types: []\n        labels:", /types/],
    ["a department", "floors.yaml", "batch: 1\n", "batch: 1\ndepartment: home\n", /department/],
    ["a duplicate key", "floors.yaml", "key: wall-tiles", "key: ceramic-porcelain", /duplicate key "ceramic-porcelain"/],
    ["an unknown label value", "floors.yaml", "values: [matte, polished]", "values: [matte, satin]", /unknown value "satin"/],
    ["an unknown label", "building.yaml", "label: series", "label: colour", /unknown label "colour"/],
    ["a condition on a label the subgroup lacks", "floors.yaml", "when: { label: application", "when: { label: grade", /condition/],
    ["a shortcut to an unknown node", "hardware.yaml", "shortcut: cement,", "shortcut: nowhere,", /shortcut/],
    ["an empty language", "floors.yaml", "[Tile, Плитка, Сафол]", "[Tile, Плитка, '']", /empty/],
    ["a bad key", "floors.yaml", "key: tiles", "key: Tiles_1", /key/],
    ["a pass-through subgroup with siblings", "floors.yaml", "      - { key: wall-tiles,", "      - { key: wall-tiles, pass: true,", /"wall-tiles" is pass-through but not the only entry of "tiles"/],
    ["two catch-all subgroups in a category", "hardware.yaml", "        n: [Hex bolts,", "        fallback: true\n        n: [Hex bolts,", /"hardware" has 2 catch-all subgroups/],
    ["a category missing from order.yaml", "order.yaml", "paint, ", "", /"paint" is not listed in order.yaml/],
    ["an order.yaml entry without a file", "order.yaml", "hardware]", "hardware, garden]", /order.yaml lists "garden", which has no category file/],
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

describe("entries that join a category in a later batch", () => {
  const ids = (dir: string, batches?: number[] | "all") => new Set(readCatalog(dir, batches).nodes.map((n) => n.id));
  /** Floors (batch 1) gains a batch-2 group with a subgroup, and a batch-2 subgroup in an existing group. */
  const withAdditions = () =>
    brokenCopy((d) => {
      patch(
        d,
        "floors.yaml",
        "  - key: floors-other\n",
        [
          "  - key: stair-parts",
          "    n: [Stair parts, Ступени и перила, Зинаҳо ва панҷараҳо]",
          "    batch: 2",
          "    subgroups:",
          "      - { key: stair-tread, n: [Stair treads, Ступени, Пояҳои зина], pass: true }",
          "  - key: floors-other",
          "",
        ].join("\n"),
      );
      patch(
        d,
        "floors.yaml",
        "      - { key: wall-tiles,",
        "      - { key: mosaic-tile, n: [Mosaic tile, Мозаика, Мозаика], batch: 2 }\n      - { key: wall-tiles,",
      );
    });

  it("holds back an entry from a later batch until that batch is approved", async () => {
    const dir = withAdditions();
    for (const id of ["stair-parts", "stair-tread", "mosaic-tile"]) {
      expect(ids(dir).has(id), `${id} with the manifest's [1]`).toBe(false);
      expect(ids(dir, [1, 2]).has(id), `${id} with [1, 2]`).toBe(true);
      expect(ids(dir, "all").has(id), `${id} with all`).toBe(true);
    }
    // A held-back subgroup brings no labels; an approved one inherits its category's.
    expect(readCatalog(dir).subgroupLabels.some((t) => t.subgroupId === "stair-tread")).toBe(false);
    expect(readCatalog(dir, [1, 2]).subgroupLabels.filter((t) => t.subgroupId === "stair-tread").map((t) => t.labelId)).toEqual(["material"]);
    // The import follows the manifest too.
    await importCatalog(prisma, { dir });
    expect(await prisma.catalogNode.count({ where: { id: { in: ["stair-parts", "stair-tread", "mosaic-tile"] } } })).toBe(0);
    await importCatalog(prisma, { dir, batches: [1, 2] });
    expect(await prisma.catalogNode.findUniqueOrThrow({ where: { id: "stair-tread" } })).toMatchObject({
      ancestorIds: ["floors", "stair-parts"],
    });
  });

  it("refuses an entry whose batch is earlier than its parent's", () => {
    const dir = brokenCopy((d) => patch(d, "paint.yaml", "  - key: paint-all\n", "  - key: paint-all\n    batch: 1\n"));
    expect(() => readCatalog(dir, "all")).toThrow(/"paint-all" is in batch 1, earlier than its parent's batch 2/);
  });

  it("refuses a shortcut into a later batch, in every read", () => {
    const dir = brokenCopy((d) =>
      patch(d, "hardware.yaml", "  - key: bolts\n", "  - { shortcut: wall-paint, key: shortcut-paint, n: [Paint, Краска, Ранг] }\n  - key: bolts\n"),
    );
    for (const batches of [undefined, [1, 2], "all"] as const) {
      expect(() => readCatalog(dir, batches as number[] | "all" | undefined)).toThrow(/"shortcut-paint" \(batch 1\) points at "wall-paint" in batch 2, a later batch/);
    }
  });

  it("refuses a shortcut whose target's batch is not approved", () => {
    const dir = brokenCopy((d) =>
      patch(
        d,
        "hardware.yaml",
        "  - key: bolts\n",
        "  - { shortcut: wall-paint, key: shortcut-paint, n: [Paint, Краска, Ранг], batch: 3 }\n  - key: bolts\n",
      ),
    );
    expect(() => readCatalog(dir, [1, 3])).toThrow(/"shortcut-paint" points at "wall-paint" in batch 2, which is not approved/);
    expect(ids(dir, [1, 2, 3]).has("shortcut-paint")).toBe(true);
    expect(ids(dir, [1, 2]).has("shortcut-paint")).toBe(false);
  });

  it("orders categories as order.yaml lists them, whatever the file names and whichever batches are approved", () => {
    // Paint (batch 2) renamed to sort first by file name, and listed first in order.yaml.
    const dir = brokenCopy((d) => {
      renameSync(join(d, "paint.yaml"), join(d, "a-paint.yaml"));
      patch(d, "order.yaml", "[building, floors, paint, hardware]", "[paint, hardware, building, floors]");
    });
    const order = (batches?: number[] | "all") =>
      Object.fromEntries(readCatalog(dir, batches).nodes.filter((n) => n.level === "category").map((n) => [n.id, n.sortOrder]));
    expect(order([1])).toEqual({ hardware: 1, building: 2, floors: 3 });
    expect(order([1, 2])).toEqual({ paint: 0, hardware: 1, building: 2, floors: 3 });
  });
});

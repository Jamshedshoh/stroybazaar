// Checks the real catalog content (packages/db/catalog), every batch included, as it is written.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { LEGACY_SUBGROUP, readCatalog, type CatalogRows } from "@stroybazaar/db";
import { isCatalogIconName, LABEL_UNITS } from "@stroybazaar/shared";
import { describe, expect, it } from "vitest";
import { SOURCES } from "./catalog-sources";

const DIR = resolve(import.meta.dirname, "../../../packages/db/catalog");

/** The categories StroyBazaar sold before the catalog; old links and products point at these ids. */
const LEGACY = ["cement", "rebar", "bricks", "tiles", "paint", "plumbing", "electrical", "timber", "tools"];

/** The building trade's categories, shown first in this order (spec: Category order); later batches add the rest. */
const TRADE = [
  "building-materials", "timber", "tools", "plumbing", "electrical", "paint", "floors", "doors-windows",
  "hardware", "fastening-joining", "heating-cooling", "bath", "kitchen", "lighting",
];

let rows: CatalogRows | undefined;
const catalog = () => (rows ??= readCatalog(DIR, "all"));

describe("the catalog content", () => {
  it("passes the importer's checks, every batch included", () => {
    expect(() => catalog()).not.toThrow();
  });

  it("loads the approved batches on their own (a shortcut into an unapproved batch would fail here)", () => {
    expect(readCatalog(DIR).nodes.length).toBeGreaterThan(0);
  });

  it("has three levels with the categories at the top, the building trade's first", () => {
    const { nodes } = catalog();
    expect([...new Set(nodes.map((n) => n.level))].sort()).toEqual(["category", "group", "subgroup"]);
    const categories = nodes.filter((n) => n.level === "category").sort((a, b) => a.sortOrder - b.sortOrder);
    expect(categories.every((c) => c.parentId === null)).toBe(true);
    const trade = categories.map((c) => c.id).filter((id) => TRADE.includes(id));
    expect(categories.slice(0, trade.length).map((c) => c.id)).toEqual(TRADE.filter((id) => trade.includes(id)));
  });

  it("has the selling units and a label library", () => {
    const { units, labels } = catalog();
    expect(units.map((u) => u.id)).toEqual(
      expect.arrayContaining(["piece", "bag", "t", "kg", "m", "m2", "m3", "l", "roll", "sheet", "pack", "box", "set", "pair", "pallet", "linear-m"]),
    );
    // The old free-text units of seeded products resolve through aliases.
    const aliases = new Set(units.flatMap((u) => u.aliases));
    for (const old of ["bag", "мешок", "халта", "ton", "тонна", "piece", "шт.", "дона", "m²", "м²"]) expect(aliases, old).toContain(old);
    expect(labels.length).toBeGreaterThan(0);
  });

  it("names everything in en, ru and tj", () => {
    const { nodes, labels, values, units } = catalog();
    const empty = [...nodes, ...labels, ...values, ...units]
      .filter((entry) => !(entry.name.en.trim() && entry.name.ru.trim() && entry.name.tj.trim()))
      .map((entry) => ("id" in entry ? entry.id : `${entry.labelId}:${entry.key}`));
    expect(empty).toEqual([]);
  });

  it("gives every number label a unit from the metric list the admin site offers", () => {
    const wrong = catalog()
      .labels.filter((label) => label.fieldType === "number" && !(LABEL_UNITS as readonly string[]).includes(label.unit ?? ""))
      .map((label) => `${label.id} (${label.unit})`);
    expect(wrong).toEqual([]);
  });

  it("draws every icon from the built-in set the sites and apps can render", () => {
    const wrong = catalog()
      .nodes.filter((n) => n.icon !== null && !isCatalogIconName(n.icon))
      .map((n) => `${n.id} (${n.icon})`);
    expect(wrong).toEqual([]);
  });

  it("gives every category exactly one catch-all subgroup", () => {
    const { nodes } = catalog();
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const categoryOf = (id: string): string | null => {
      for (let node = byId.get(id); node; node = node.parentId ? byId.get(node.parentId) : undefined) if (node.level === "category") return node.id;
      return null;
    };
    const fallbacks = new Map(nodes.filter((n) => n.level === "category").map((n) => [n.id, 0]));
    for (const node of nodes) if (node.fallback) fallbacks.set(categoryOf(node.id)!, (fallbacks.get(categoryOf(node.id)!) ?? 0) + 1);
    expect([...fallbacks].filter(([, count]) => count !== 1)).toEqual([]);
  });

  it("traces every source name in the change log", () => {
    const path = join(DIR, "CHANGELOG.md");
    expect(existsSync(path)).toBe(true);
    const log = readFileSync(path, "utf8");
    for (const [heading, names] of Object.entries(SOURCES)) {
      const start = log.indexOf(`## ${heading}`);
      expect(start, heading).toBeGreaterThanOrEqual(0);
      const next = log.indexOf("\n## ", start + 1);
      const section = log.slice(start, next < 0 ? undefined : next);
      const missing = names.filter((name) => !section.includes(`| ${name} |`));
      expect(missing, heading).toEqual([]);
    }
  });

  it(`keeps the ${LEGACY.length} legacy category ids as catalog nodes (${LEGACY.join(", ")})`, () => {
    const ids = new Set(catalog().nodes.map((n) => n.id));
    expect(LEGACY.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("moves the old cement and rebar products to real subgroups", () => {
    const subgroups = new Set(catalog().nodes.filter((n) => n.level === "subgroup" && !n.linkToId).map((n) => n.id));
    expect(Object.entries(LEGACY_SUBGROUP).filter(([, id]) => !subgroups.has(id))).toEqual([]);
  });

  it("keeps the approved batch's ways in from the five-level catalog: tile adhesive and grout from Tile, bitumen rolls from Roofing", () => {
    const nodes = readCatalog(DIR).nodes;
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const under = (id: string, ancestor: string) => {
      for (let n = byId.get(id); n; n = n.parentId ? byId.get(n.parentId) : undefined) if (n.id === ancestor) return true;
      return false;
    };
    const reaches = (from: string, target: string) => nodes.some((n) => n.linkToId === target && under(n.id, from));
    expect({ tileAdhesiveAndGrout: reaches("tiles", "dry-mixes"), bitumenRolls: reaches("roofing", "waterproofing-all") }).toEqual({
      tileAdhesiveAndGrout: true,
      bitumenRolls: true,
    });
  });

  it("files each kind of product under one kind field, so a supplier's search does not offer it in two places", () => {
    const kindLabels = new Set(catalog().labels.filter((l) => l.id.endsWith("-kind")).map((l) => l.id));
    const fields = new Map<string, Set<string>>();
    for (const value of catalog().values.filter((v) => kindLabels.has(v.labelId))) {
      const name = value.name.en.toLowerCase();
      fields.set(name, (fields.get(name) ?? new Set()).add(value.labelId));
    }
    expect([...fields].filter(([, labels]) => labels.size > 1).map(([name, labels]) => `${name}: ${[...labels].join(", ")}`)).toEqual([]);
  });

  it("uses every label and value key", () => {
    const { labels, values, subgroupLabels } = catalog();
    const usedLabels = new Set(subgroupLabels.map((t) => t.labelId));
    expect(labels.filter((l) => !usedLabels.has(l.id)).map((l) => l.id)).toEqual([]);
    // A value is used when a subgroup lists it, or takes its label without narrowing the values.
    const open = new Set(subgroupLabels.filter((t) => t.values.length === 0).map((t) => t.labelId));
    const listed = new Set(subgroupLabels.flatMap((t) => t.values.map((v) => `${t.labelId}:${v}`)));
    const unused = values.filter((v) => !open.has(v.labelId) && !listed.has(`${v.labelId}:${v.key}`)).map((v) => `${v.labelId}:${v.key}`);
    expect(unused).toEqual([]);
  });
});

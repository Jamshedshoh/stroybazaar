// Checks the real catalog content (packages/db/catalog), every batch included, as it is written.
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { LEGACY_TYPE, readCatalog, type CatalogRows } from "@stroybazaar/db";
import { isCatalogIconName, LABEL_UNITS } from "@stroybazaar/shared";
import { describe, expect, it } from "vitest";

const DIR = resolve(import.meta.dirname, "../../../packages/db/catalog");

/** The categories StroyBazaar sold before the catalog; old links and products point at these ids. */
const LEGACY = ["cement", "rebar", "bricks", "tiles", "paint", "plumbing", "electrical", "timber", "tools"];

/** The brief's source catalog (Part 1), both lists as written. */
const SOURCES = {
  "A. Industrial & MRO Supplies": [
    "Abrading & Polishing", "Electrical Power & Control", "Fabricating", "Facility & Grounds", "Fastening & Joining", "Filtering",
    "Flow & Level Control", "Furniture & Storage", "Hand Tools", "Hardware", "Heating & Cooling", "Lighting", "Lubricating",
    "Material Handling", "Measuring & Inspecting", "Office Supplies & Signs", "Pipe, Tubing, Hose & Fittings", "Plumbing & Janitorial",
    "Power Transmission", "Pressure & Temperature Control", "Pulling & Lifting", "Raw Materials", "Safety Supplies", "Sawing & Cutting",
    "Sealing", "Shipping", "Suspending",
  ],
  "B. Home Improvement & Building Supplies": [
    "Appliances", "Bath", "Blinds & Window Coverings", "Building Materials", "Christmas", "Cleaning", "Décor & Furniture", "Doors & Windows",
    "Electrical", "Floors & Area Rugs", "Hardware", "Heating & Cooling", "Kitchen", "Lawn & Garden Centre", "Lighting & Ceiling Fans",
    "Lumber & Composites", "Outdoor Living & Patio", "Outdoor Power Equipment", "Paint", "Plumbing", "Sheds & Outdoor Structures",
    "Storage & Organization", "Smart Home", "Tools", "Snow & Ice Removal",
  ],
};

let rows: CatalogRows | undefined;
const catalog = () => (rows ??= readCatalog(DIR, "all"));

describe("the catalog content", () => {
  it("passes the importer's checks, every batch included", () => {
    expect(() => catalog()).not.toThrow();
  });

  it("has both departments, the selling units and a label library", () => {
    const { nodes, units, labels } = catalog();
    expect(nodes.filter((n) => n.level === "department").map((n) => n.id).sort()).toEqual(["home-improvement", "industrial-mro"]);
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

  it("gives every category exactly one fallback product type", () => {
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

  it("moves the old cement and rebar products to real product types", () => {
    const types = new Set(catalog().nodes.filter((n) => n.level === "productType" && !n.linkToId).map((n) => n.id));
    expect(Object.entries(LEGACY_TYPE).filter(([, type]) => !types.has(type))).toEqual([]);
  });

  it("uses every label and value key", () => {
    const { labels, values, typeLabels } = catalog();
    const usedLabels = new Set(typeLabels.map((t) => t.labelId));
    expect(labels.filter((l) => !usedLabels.has(l.id)).map((l) => l.id)).toEqual([]);
    // A value is used when a type lists it, or takes its label without narrowing the values.
    const open = new Set(typeLabels.filter((t) => t.values.length === 0).map((t) => t.labelId));
    const listed = new Set(typeLabels.flatMap((t) => t.values.map((v) => `${t.labelId}:${v}`)));
    const unused = values.filter((v) => !open.has(v.labelId) && !listed.has(`${v.labelId}:${v.key}`)).map((v) => `${v.labelId}:${v.key}`);
    expect(unused).toEqual([]);
  });
});

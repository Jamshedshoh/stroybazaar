import { describe, expect, it } from "vitest";
import {
  CATALOG_ICONS,
  catalogQueryFromFields,
  checkSpecs,
  computeFacets,
  formatFilters,
  matchesFilters,
  missingRequired,
  parseDecimal,
  parseFilters,
  parseIcon,
  readCatalogQuery,
  specsForMove,
  type FacetProduct,
  type SubgroupField,
  unitChoices,
} from "./index";

const label = (key: string, over: Partial<SubgroupField> = {}): SubgroupField => ({
  key,
  family: "P2",
  fieldType: "single",
  unit: null,
  requirement: "optional",
  condition: null,
  values: [],
  allowSuggestions: false,
  filter: true,
  shownOnPage: true,
  sortOrder: 0,
  ...over,
});

const tile: SubgroupField[] = [
  label("finish", { values: ["matte", "polished"], requirement: "required", sortOrder: 1 }),
  label("application", { fieldType: "multi", values: ["floor", "wall"], family: "P3", sortOrder: 2 }),
  label("slip", {
    values: ["r9", "r10"],
    requirement: "conditional",
    condition: { label: "application", value: "floor" },
    family: "P4",
    sortOrder: 3,
  }),
  label("thickness", { fieldType: "number", unit: "mm", family: "P5", sortOrder: 4 }),
  label("frost", { fieldType: "boolean", family: "P4", sortOrder: 5 }),
  label("series", { fieldType: "text", family: "P1", sortOrder: 6 }),
];

describe("checkSpecs", () => {
  it('drops empty inputs and coerces "12,5" to 12.5', () => {
    const { specs, problems } = checkSpecs(tile, { finish: "", application: [], series: null, thickness: "12,5", frost: false });
    expect(problems).toEqual([]);
    expect(specs).toEqual({ thickness: 12.5, frost: false });
  });

  it("reports UNKNOWN_LABEL, WRONG_TYPE, UNKNOWN_VALUE and TOO_LONG", () => {
    const { specs, problems } = checkSpecs(tile, {
      colour: "red",
      thickness: "thick",
      frost: "yes",
      finish: "glossy",
      application: ["floor", "roof"],
      series: "x".repeat(201),
    });
    expect(specs).toEqual({});
    expect(problems).toEqual([
      { label: "colour", code: "UNKNOWN_LABEL" },
      { label: "thickness", code: "WRONG_TYPE" },
      { label: "frost", code: "WRONG_TYPE" },
      { label: "finish", code: "UNKNOWN_VALUE" },
      { label: "application", code: "UNKNOWN_VALUE" },
      { label: "series", code: "TOO_LONG" },
    ]);
  });

  it("de-duplicates a multi choice and trims text", () => {
    const { specs } = checkSpecs(tile, { application: ["wall", "floor", "wall"], series: "  Pro  " });
    expect(specs).toEqual({ application: ["wall", "floor"], series: "Pro" });
  });

  it("accepts a single choice sent as a one-item list from a form, and rejects two", () => {
    expect(checkSpecs(tile, { finish: ["matte"] }).specs).toEqual({ finish: "matte" });
    expect(checkSpecs(tile, { finish: ["matte", "polished"] }).problems).toEqual([{ label: "finish", code: "WRONG_TYPE" }]);
  });
});

describe("missingRequired", () => {
  it("lists required and triggered conditional labels only", () => {
    expect(missingRequired(tile, {})).toEqual(["finish"]);
    expect(missingRequired(tile, { application: ["wall"] })).toEqual(["finish"]);
    expect(missingRequired(tile, { application: ["floor"] })).toEqual(["finish", "slip"]);
    expect(missingRequired(tile, { finish: "matte", application: ["floor"], slip: "r10" })).toEqual([]);
  });

  it("checks a single-choice condition by equality", () => {
    const labels = [label("type", { values: ["a", "b"] }), label("extra", { requirement: "conditional", condition: { label: "type", value: "b" } })];
    expect(missingRequired(labels, { type: "a" })).toEqual([]);
    expect(missingRequired(labels, { type: "b" })).toEqual(["extra"]);
  });
});

describe("specsForMove", () => {
  it("keeps the labels the new subgroup also uses, and of a choice label only the values it offers", () => {
    const stored = { finish: "glossy", application: ["floor", "roof"], thickness: 8, colour: "white", frost: true };
    const mosaic = [
      label("finish", { values: ["matte", "polished"] }),
      label("application", { fieldType: "multi", values: ["floor", "wall"] }),
      label("thickness", { fieldType: "number" }),
      label("frost", { fieldType: "boolean" }),
    ];
    expect(specsForMove(stored, mosaic)).toEqual({ application: ["floor"], thickness: 8, frost: true });
  });

  it("drops a list none of whose values the new subgroup offers", () => {
    expect(specsForMove({ application: ["roof"] }, [label("application", { fieldType: "multi", values: ["floor"] })])).toEqual({});
  });
});

describe("parseDecimal", () => {
  it("accepts 12, 12.5, \" 12,5 \", -3 and rejects 1.2.3, abc, \"\", 12,5,1", () => {
    expect(parseDecimal("12")).toBe(12);
    expect(parseDecimal("12.5")).toBe(12.5);
    expect(parseDecimal(" 12,5 ")).toBe(12.5);
    expect(parseDecimal("-3")).toBe(-3);
    for (const bad of ["1.2.3", "abc", "", "  ", "12,5,1", "1e3", "12."]) expect(parseDecimal(bad)).toBeNull();
  });
});

describe("filters string", () => {
  it("parseFilters ignores malformed segments and bad keys", () => {
    expect(parseFilters("finish:matte,polished;;bad key:x;thickness:8..12;frost:true;len:..200;x:;Upper:a;w:5..;y:..;z:a..b")).toEqual({
      finish: ["matte", "polished"],
      thickness: { min: 8, max: 12 },
      frost: true,
      len: { max: 200 },
      w: { min: 5 },
    });
    expect(parseFilters(undefined)).toEqual({});
    expect(parseFilters("%%%")).toEqual({});
  });

  it("formatFilters round-trips parseFilters and is order-independent", () => {
    const a = formatFilters({ thickness: { min: 8, max: 12 }, finish: ["polished", "matte"], frost: true, len: { max: 200 } });
    const b = formatFilters({ len: { max: 200 }, frost: true, finish: ["matte", "polished"], thickness: { max: 12, min: 8 } });
    expect(a).toBe(b);
    expect(a).toBe("finish:matte,polished;frost:true;len:..200;thickness:8..12");
    expect(parseFilters(a)).toEqual({ finish: ["matte", "polished"], frost: true, len: { max: 200 }, thickness: { min: 8, max: 12 } });
    expect(formatFilters({ finish: [], w: {} })).toBe("");
  });
});

describe("catalog links", () => {
  it("readCatalogQuery drops what the API would refuse, so a bad link still opens", () => {
    expect(readCatalogQuery({ filters: "thickness:12..8x;finish:matte;;Bad:x", priceMin: "abc", priceMax: "-5", q: "  " })).toEqual({
      filters: "finish:matte",
      priceMin: undefined,
      priceMax: undefined,
      q: undefined,
    });
    expect(readCatalogQuery({ filters: "%%%", priceMin: "12,5", priceMax: "40", q: " tile " })).toEqual({
      filters: undefined,
      priceMin: 12.5,
      priceMax: 40,
      q: "tile",
    });
    expect(readCatalogQuery({}).filters).toBeUndefined();
    expect(readCatalogQuery({ q: "x".repeat(150) }).q).toHaveLength(100);
    const long = Array.from({ length: 200 }, (_, i) => `label-${i}:value-${i}`).join(";");
    expect(readCatalogQuery({ filters: long }).filters).toBeUndefined();
  });

  it("catalogQueryFromFields reads the filters form, decimal commas included", () => {
    expect(
      catalogQueryFromFields([
        ["v.finish", "polished"],
        ["v.finish", "matte"],
        ["min.thickness", "12,5"],
        ["max.thickness", ""],
        ["min.width", "wide"],
        ["b.frost-resistant", "true"],
        ["b.heated", ""],
        ["priceMin", "100"],
        ["priceMax", "2,5"],
        ["q", " grey "],
        ["apply", "1"],
      ]),
    ).toEqual({ filters: "finish:matte,polished;frost-resistant:true;thickness:12.5..", priceMin: 100, priceMax: 2.5, q: "grey" });
    expect(catalogQueryFromFields([["v.finish", ""]])).toEqual({ filters: undefined, priceMin: undefined, priceMax: undefined, q: undefined });
  });
});

describe("facets", () => {
  const labelsBySubgroup = new Map<string, SubgroupField[]>([
    ["tile", tile],
    ["bolt", [label("finish", { values: ["matte", "zinc"] }), label("thickness", { fieldType: "number", unit: "mm", family: "P5" })]],
  ]);
  const products: FacetProduct[] = [
    { subgroupId: "tile", specs: { finish: "matte", application: ["floor"], thickness: 8, frost: true, series: "A" } },
    { subgroupId: "tile", specs: { finish: "polished", application: ["wall"], thickness: 10 } },
    { subgroupId: "tile", specs: { finish: "matte", application: ["floor", "wall"], thickness: 12, slip: "r10" } },
    { subgroupId: "bolt", specs: { finish: "zinc", thickness: 6 } },
  ];
  const approved = (_label: string, value: string) => value !== "polished";
  const byLabel = (facets: ReturnType<typeof computeFacets>["facets"]) => Object.fromEntries(facets.map((f) => [f.label, f]));

  it("matchesFilters applies choice, range and boolean filters and ignores unknown labels", () => {
    const labels = new Map(tile.map((l) => [l.key, l]));
    expect(matchesFilters(products[0]!.specs, { finish: ["matte"], thickness: { max: 9 }, frost: true }, labels)).toBe(true);
    expect(matchesFilters(products[1]!.specs, { finish: ["matte"] }, labels)).toBe(false);
    expect(matchesFilters(products[1]!.specs, { thickness: { min: 11 } }, labels)).toBe(false);
    expect(matchesFilters(products[1]!.specs, { unknown: ["x"] }, labels)).toBe(true);
    expect(matchesFilters(products[1]!.specs, { application: ["floor", "wall"] }, labels)).toBe(true);
  });

  it("excludes the label's own selection from its counts", () => {
    const { facets } = computeFacets(products, labelsBySubgroup, { finish: ["matte"] }, approved);
    const f = byLabel(facets);
    // finish counts ignore the finish selection: matte 2, zinc 1 (polished is not approved).
    expect(f.finish).toEqual({ label: "finish", kind: "values", options: [{ value: "matte", count: 2 }, { value: "zinc", count: 1 }] });
    // application counts respect the finish selection: the 2 matte tiles.
    expect(f.application).toEqual({ label: "application", kind: "values", options: [{ value: "floor", count: 2 }, { value: "wall", count: 1 }] });
    expect(f.thickness).toEqual({ label: "thickness", kind: "range", min: 8, max: 12, unit: "mm" });
    expect(f.frost).toEqual({ label: "frost", kind: "boolean", count: 1 });
  });

  it("drops 0-count and unapproved options and never offers text labels", () => {
    const { facets, more } = computeFacets(products, labelsBySubgroup, {}, approved);
    const all = [...facets, ...more];
    expect(all.find((f) => f.label === "series")).toBeUndefined();
    const finish = all.find((f) => f.label === "finish");
    expect(finish).toEqual({ label: "finish", kind: "values", options: [{ value: "matte", count: 2 }, { value: "zinc", count: 1 }] });
    const unfiltered = computeFacets(products, new Map([["tile", tile.map((l) => ({ ...l, filter: l.key !== "slip" }))]]), {}, () => true);
    expect([...unfiltered.facets, ...unfiltered.more].find((f) => f.label === "slip")).toBeUndefined();
  });

  it("ranks by coverage, then family, and splits after 8", () => {
    const { facets } = computeFacets(products, labelsBySubgroup, {}, () => true);
    expect(facets.map((f) => f.label)).toEqual(["finish", "thickness", "application", "frost", "slip"]);
    const many = Array.from({ length: 10 }, (_, i) => label(`l${i}`, { fieldType: "boolean", family: "P1" }));
    const wide = computeFacets([{ subgroupId: "w", specs: Object.fromEntries(many.map((l) => [l.key, true])) }], new Map([["w", many]]), {}, () => true);
    expect(wide.facets).toHaveLength(8);
    expect(wide.more.map((f) => f.label)).toEqual(["l8", "l9"]);
  });

  it("a boolean facet whose matched products are all false is dropped", () => {
    const { facets } = computeFacets([{ subgroupId: "tile", specs: { frost: false } }], labelsBySubgroup, {}, () => true);
    expect(facets).toEqual([]);
  });
});

describe("icons", () => {
  it("parseIcon reads builtin names and media:<24 hex>, and returns null for unknown names", () => {
    expect(parseIcon("hammer")).toEqual({ kind: "builtin", name: "hammer" });
    expect(parseIcon("media:65a1b2c3d4e5f60718293a4b")).toEqual({ kind: "media", id: "65a1b2c3d4e5f60718293a4b" });
    for (const bad of ["no-such-icon", "media:xyz", "", null, undefined]) expect(parseIcon(bad)).toBeNull();
  });

  it("CATALOG_ICONS names are unique keys", () => {
    const names = CATALOG_ICONS.map((i) => i.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThanOrEqual(80);
    for (const name of names) expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});

describe("unitChoices", () => {
  const bag = { id: "bag", name: "Bag" };
  const piece = { id: "piece", name: "Piece" };
  it("offers the visible units, plus the product's own unit when an admin has hidden it", () => {
    expect(unitChoices([bag, piece], null)).toEqual([bag, piece]);
    expect(unitChoices([bag, piece], piece)).toEqual([bag, piece]);
    const bucket = { id: "bucket-20-l", name: "Bucket 20 L" };
    expect(unitChoices([bag, piece], bucket)).toEqual([bucket, bag, piece]);
  });
});

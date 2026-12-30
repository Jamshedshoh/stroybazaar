// Catalog rules shared by the servers and every client: checking a product's specs, deciding
// whether it is complete, the buyer filter string, and the facets a buyer can filter by.
// Pure TypeScript with no dependencies: both mobile apps import this package.

export type Family = "P1" | "P2" | "P3" | "P4" | "P5" | "P6";
export type FieldType = "single" | "multi" | "number" | "boolean" | "text";
export type Requirement = "required" | "conditional" | "recommended" | "optional";
export type SpecValue = string | string[] | number | boolean;
export type Specs = Record<string, SpecValue>;

export const FAMILIES: readonly Family[] = ["P1", "P2", "P3", "P4", "P5", "P6"];
export const FIELD_TYPES: readonly FieldType[] = ["single", "multi", "number", "boolean", "text"];
export const REQUIREMENTS: readonly Requirement[] = ["required", "conditional", "recommended", "optional"];

/** Node, label, value and unit keys. */
export const CATALOG_KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SPEC_TEXT_MAX = 200;
/**
 * The units number labels may use: metric only. Past the basic ones, the units the catalog's specs need:
 * cable cross-section, density, thermal conductivity, setting, drying and recoat times, paint coverage,
 * pump flow, a power tool's speed, torque, impact energy and battery capacity, and the heating, airflow, noise
 * and light output of appliances and fixtures.
 */
export const LABEL_UNITS = [
  "mm", "m", "m²", "m³", "kg", "t", "L", "V", "A", "W", "°C", "bar", "MPa", "%",
  "mm²", "kg/m³", "W/(m·K)", "min", "h", "m²/L", "L/min", "rpm", "N·m", "J", "Ah",
  "kW", "m³/h", "dB", "lm",
] as const;

/** One label as one subgroup uses it: a field its products fill in. */
export type SubgroupField = {
  key: string;
  family: Family;
  fieldType: FieldType;
  unit: string | null;
  requirement: Requirement;
  condition: { label: string; value: string } | null;
  /** Value keys this subgroup offers (for a supplier: approved ones plus their own pending ones). */
  values: string[];
  allowSuggestions: boolean;
  filter: boolean;
  shownOnPage: boolean;
  sortOrder: number;
};

export type SpecProblem = { label: string; code: "UNKNOWN_LABEL" | "WRONG_TYPE" | "UNKNOWN_VALUE" | "TOO_LONG" };

const isEmpty = (value: unknown) =>
  value === undefined || value === null || (typeof value === "string" && value.trim() === "") || (Array.isArray(value) && value.length === 0);

/**
 * A number as a person types it: "12", "12.5", "12,5" (Russian and Tajik write a decimal comma) or
 * "-3", with spaces around it allowed. Anything else is null.
 */
export function parseDecimal(text: string): number | null {
  const trimmed = text.trim();
  if (!/^-?\d+([.,]\d+)?$/.test(trimmed)) return null;
  return Number(trimmed.replace(",", "."));
}

/**
 * Checks what a supplier sent for a subgroup's labels. Returns the cleaned specs (empty values
 * dropped, numbers coerced, choices de-duplicated) and one problem per label that is wrong.
 */
export function checkSpecs(labels: SubgroupField[], input: Record<string, unknown>): { specs: Specs; problems: SpecProblem[] } {
  const byKey = new Map(labels.map((l) => [l.key, l]));
  const specs: Specs = {};
  const problems: SpecProblem[] = [];
  for (const [key, raw] of Object.entries(input)) {
    if (isEmpty(raw)) continue;
    const label = byKey.get(key);
    if (!label) {
      problems.push({ label: key, code: "UNKNOWN_LABEL" });
      continue;
    }
    const problem = (code: SpecProblem["code"]) => problems.push({ label: key, code });
    switch (label.fieldType) {
      case "number": {
        const value = typeof raw === "number" ? raw : typeof raw === "string" ? parseDecimal(raw) : null;
        if (value === null || !Number.isFinite(value)) problem("WRONG_TYPE");
        else specs[key] = value;
        break;
      }
      case "boolean":
        if (typeof raw === "boolean") specs[key] = raw;
        else problem("WRONG_TYPE");
        break;
      case "text":
        if (typeof raw !== "string") problem("WRONG_TYPE");
        else if (raw.trim().length > SPEC_TEXT_MAX) problem("TOO_LONG");
        else specs[key] = raw.trim();
        break;
      case "single": {
        // Forms send repeated fields as lists; a one-item list is a single choice.
        const value = Array.isArray(raw) && raw.length === 1 ? raw[0] : raw;
        if (typeof value !== "string") problem("WRONG_TYPE");
        else if (!label.values.includes(value)) problem("UNKNOWN_VALUE");
        else specs[key] = value;
        break;
      }
      case "multi": {
        const list = typeof raw === "string" ? [raw] : raw;
        if (!Array.isArray(list) || !list.every((v) => typeof v === "string")) problem("WRONG_TYPE");
        else if (!list.every((v) => label.values.includes(v))) problem("UNKNOWN_VALUE");
        else specs[key] = [...new Set(list as string[])];
        break;
      }
    }
  }
  return { specs, problems };
}

/**
 * The specs a product keeps when it moves to another subgroup: the labels the new subgroup also
 * uses, and of a choice label only the values it offers there (`offered`: the subgroup's fields,
 * with the supplier's own pending values when a supplier moves it). The rest is dropped. The API
 * applies it to a move; the supplier forms apply it to what they carry into another subgroup.
 */
export function specsForMove<V>(specs: Record<string, V>, offered: SubgroupField[]): Record<string, V> {
  const fields = new Map(offered.map((f) => [f.key, f]));
  const kept: Record<string, V> = {};
  for (const [key, value] of Object.entries(specs)) {
    const field = fields.get(key);
    if (!field) continue;
    if (field.fieldType !== "single" && field.fieldType !== "multi") {
      kept[key] = value;
      continue;
    }
    const allowed = new Set(field.values);
    if (Array.isArray(value)) {
      const list = value.filter((v) => typeof v === "string" && allowed.has(v));
      if (list.length) kept[key] = list as V;
    } else if (typeof value === "string" && allowed.has(value)) kept[key] = value;
  }
  return kept;
}

const hasValue = (specs: Specs, key: string) => !isEmpty(specs[key]);

const conditionHolds = (condition: SubgroupField["condition"], specs: Specs) => {
  if (!condition) return false;
  const value = specs[condition.label];
  return Array.isArray(value) ? value.includes(condition.value) : value === condition.value;
};

/** The required labels (and conditional ones whose condition holds) that have no value, in order. */
export function missingRequired(labels: SubgroupField[], specs: Specs): string[] {
  return [...labels]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((l) => (l.requirement === "required" || (l.requirement === "conditional" && conditionHolds(l.condition, specs))) && !hasValue(specs, l.key))
    .map((l) => l.key);
}

// ---------------------------------------------------------------------------------------------
// A supplier's product form. The website and the mobile app name their fields the same way:
//   spec.<label>     the value: a value key, repeated for several choices; a number as typed; "true"/"false"
//   suggest.<label>  a value the supplier types when the list has nothing that fits

export type SpecSuggestion = { label: string; text: string };
/** Field values by name; a repeated field is a list. */
export type SpecFields = Record<string, string | string[] | undefined>;

const listOf = (value: string | string[] | undefined) => (value === undefined ? [] : Array.isArray(value) ? value : [value]);

/**
 * The units a product form offers: the visible ones, plus the product's own unit first when an
 * admin has hidden it, so editing the product never quietly sells it in another unit.
 */
export function unitChoices<U extends { id: string }>(units: U[], current: U | null): U[] {
  return current && !units.some((u) => u.id === current.id) ? [current, ...units] : units;
}

/**
 * Reads a subgroup's labels from form fields. Empty fields are left out; a number is read with a
 * decimal comma or point, and one that isn't a number is kept as typed so the API names the label.
 * A suggestion replaces a single choice and joins several choices. Fields of other labels are ignored.
 */
export function specsFromFields(
  fields: SpecFields,
  labels: Pick<SubgroupField, "key" | "fieldType" | "allowSuggestions">[],
): { specs: Record<string, unknown>; suggestions: SpecSuggestion[] } {
  const specs: Record<string, unknown> = {};
  const suggestions: SpecSuggestion[] = [];
  for (const label of labels) {
    const values = listOf(fields[`spec.${label.key}`])
      .map((v) => v.trim())
      .filter(Boolean);
    const takesSuggestion = label.allowSuggestions && (label.fieldType === "single" || label.fieldType === "multi");
    const suggested = takesSuggestion ? listOf(fields[`suggest.${label.key}`])[0]?.trim() : "";
    if (suggested) suggestions.push({ label: label.key, text: suggested });
    const first = values[0];
    switch (label.fieldType) {
      case "single":
        if (first && !suggested) specs[label.key] = first;
        break;
      case "multi":
        if (values.length) specs[label.key] = [...new Set(values)];
        break;
      case "number":
        if (first) specs[label.key] = parseDecimal(first) ?? first;
        break;
      case "boolean":
        if (first === "true" || first === "on") specs[label.key] = true;
        else if (first === "false") specs[label.key] = false;
        break;
      case "text":
        if (first) specs[label.key] = first;
        break;
    }
  }
  return { specs, suggestions };
}

/**
 * The required labels still empty, as the API will count them: a suggested value fills its label.
 * For marking a form before it is sent.
 */
export function missingSpecs(labels: SubgroupField[], read: { specs: Record<string, unknown>; suggestions: SpecSuggestion[] }): string[] {
  const filled: Record<string, unknown> = { ...read.specs };
  for (const s of read.suggestions) filled[s.label] ??= s.text;
  return missingRequired(labels, filled as Specs);
}

// ---------------------------------------------------------------------------------------------
// The buyer filter string: "label:v1,v2;label:min..max;label:true". It lives in shareable URLs,
// so reading it never fails: malformed parts are skipped.

export type Range = { min?: number; max?: number };
export type FilterSelection = Record<string, string[] | Range | true>;

const isRange = (value: FilterSelection[string]): value is Range => typeof value === "object" && !Array.isArray(value);
const plainNumber = (text: string) => (/^-?\d+(\.\d+)?$/.test(text) ? Number(text) : undefined);

export function parseFilters(text: string | null | undefined): FilterSelection {
  const selection: FilterSelection = {};
  for (const segment of (text ?? "").split(";")) {
    const colon = segment.indexOf(":");
    if (colon < 0) continue;
    const key = segment.slice(0, colon).trim();
    const body = segment.slice(colon + 1).trim();
    if (!CATALOG_KEY.test(key) || !body) continue;
    if (body === "true") {
      selection[key] = true;
    } else if (body.includes("..")) {
      const [from, to, extra] = body.split("..");
      if (extra !== undefined) continue;
      const min = from ? plainNumber(from) : undefined;
      const max = to ? plainNumber(to) : undefined;
      if ((from && min === undefined) || (to && max === undefined) || (min === undefined && max === undefined)) continue;
      selection[key] = { ...(min !== undefined && { min }), ...(max !== undefined && { max }) };
    } else {
      const values = body.split(",").map((v) => v.trim()).filter((v) => CATALOG_KEY.test(v));
      if (values.length) selection[key] = [...new Set(values)];
    }
  }
  return selection;
}

/** The canonical string for a selection: labels and values sorted, so equal selections share a URL. */
export function formatFilters(selection: FilterSelection): string {
  const parts: string[] = [];
  for (const key of Object.keys(selection).sort()) {
    const value = selection[key]!;
    if (value === true) parts.push(`${key}:true`);
    else if (Array.isArray(value)) {
      if (value.length) parts.push(`${key}:${[...new Set(value)].sort().join(",")}`);
    } else if (value.min !== undefined || value.max !== undefined) {
      parts.push(`${key}:${value.min ?? ""}..${value.max ?? ""}`);
    }
  }
  return parts.join(";");
}

/** What a buyer's catalog link carries besides the node: spec filters, a price range and a search. */
export type CatalogQuery = { filters?: string; priceMin?: number; priceMax?: number; q?: string; /** A button of the letter row; `readLetter` checks it. */ letter?: string };

/** The longest filter string and search the API takes. */
export const CATALOG_FILTERS_MAX = 2000;
export const CATALOG_SEARCH_MAX = 100;

const priceFrom = (text: string | undefined) => {
  const value = text === undefined ? null : parseDecimal(text);
  return value !== null && value >= 0 ? value : undefined;
};

/**
 * A catalog query read from a link, leaving out what the API would refuse: the filter string in
 * canonical form with bad parts dropped, prices that are numbers of zero or more (a decimal comma
 * is fine), and a search cut to the length the API takes. Old or hand-edited links still open.
 */
export function readCatalogQuery(params: { filters?: string; priceMin?: string; priceMax?: string; q?: string; letter?: string }): CatalogQuery {
  const filters = formatFilters(parseFilters(params.filters));
  const q = params.q?.trim().slice(0, CATALOG_SEARCH_MAX);
  return {
    filters: filters && filters.length <= CATALOG_FILTERS_MAX ? filters : undefined,
    priceMin: priceFrom(params.priceMin),
    priceMax: priceFrom(params.priceMax),
    q: q || undefined,
    letter: params.letter?.trim().slice(0, 4) || undefined,
  };
}

/**
 * A filters form's fields as a catalog query: `v.<label>` for each ticked value, `min.<label>` and
 * `max.<label>` for a range, `b.<label>` = "true" for yes, and `priceMin`, `priceMax`, `q`, `letter`. Other
 * fields are ignored, and so are labels the API doesn't know.
 */
export function catalogQueryFromFields(entries: Iterable<[string, string]>): CatalogQuery {
  const selection: FilterSelection = {};
  const plain: Record<string, string> = {};
  for (const [name, raw] of entries) {
    const value = raw.trim();
    const dot = name.indexOf(".");
    if (!value) continue;
    if (dot < 0) {
      plain[name] = value;
      continue;
    }
    const kind = name.slice(0, dot);
    const key = name.slice(dot + 1);
    const current = selection[key];
    if (kind === "v") {
      selection[key] = [...(Array.isArray(current) ? current : []), value];
    } else if (kind === "min" || kind === "max") {
      const number = parseDecimal(value);
      if (number !== null) selection[key] = { ...(current && isRange(current) ? current : {}), [kind]: number };
    } else if (kind === "b" && value === "true") {
      selection[key] = true;
    }
  }
  return readCatalogQuery({ filters: formatFilters(selection), priceMin: plain.priceMin, priceMax: plain.priceMax, q: plain.q, letter: plain.letter });
}

/**
 * Whether a product's specs match a selection. Labels missing from `labels` (unknown, renamed or
 * retired ones from an old link) are ignored; a known label needs a matching value. Values in one
 * label are alternatives; labels must all match.
 */
export function matchesFilters(specs: Specs, selection: FilterSelection, labels: Map<string, Pick<SubgroupField, "key">>): boolean {
  for (const [key, wanted] of Object.entries(selection)) {
    if (!labels.has(key)) continue;
    const value = specs[key];
    if (wanted === true) {
      if (value !== true) return false;
    } else if (Array.isArray(wanted)) {
      if (!wanted.length) continue;
      const have = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
      if (!have.some((v) => wanted.includes(v))) return false;
    } else if (isRange(wanted)) {
      if (typeof value !== "number") return false;
      if (wanted.min !== undefined && value < wanted.min) return false;
      if (wanted.max !== undefined && value > wanted.max) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// Facets: the filters that matter for the products a buyer is looking at.

export type FacetProduct = { subgroupId: string; specs: Specs };
export type Facet =
  | { label: string; kind: "values"; options: { value: string; count: number }[] }
  | { label: string; kind: "range"; min: number; max: number; unit: string | null }
  | { label: string; kind: "boolean"; count: number };

export const FACETS_SHOWN = 8;

/**
 * A label becomes a facet when it is a buyer filter in the subgroup of at least one product and some
 * product has a value for it (text labels never do). Each facet is counted over the products that
 * match every other selected filter, so its own options stay visible while one is ticked. Only
 * approved values with matches are offered. Facets are ranked by how many products have a value,
 * then family, then key; the first 8 are `facets`, the rest `more`.
 */
export function computeFacets(
  products: FacetProduct[],
  labelsBySubgroup: Map<string, SubgroupField[]>,
  selection: FilterSelection,
  isApproved: (label: string, value: string) => boolean,
): { facets: Facet[]; more: Facet[] } {
  // Every filter label across the products' subgroups, with the value order its subgroups offer.
  const known = new Map<string, SubgroupField>();
  const valueOrder = new Map<string, string[]>();
  const filterSubgroups = new Map<string, Set<string>>();
  for (const subgroupId of new Set(products.map((p) => p.subgroupId))) {
    for (const l of labelsBySubgroup.get(subgroupId) ?? []) {
      if (!known.has(l.key)) known.set(l.key, l);
      const order = valueOrder.get(l.key) ?? [];
      for (const v of l.values) if (!order.includes(v)) order.push(v);
      valueOrder.set(l.key, order);
      if (l.filter && l.fieldType !== "text") {
        filterSubgroups.set(l.key, (filterSubgroups.get(l.key) ?? new Set()).add(subgroupId));
      }
    }
  }

  const ranked: { facet: Facet; coverage: number; family: Family }[] = [];
  for (const [key, subgroups] of filterSubgroups) {
    const label = known.get(key)!;
    const others = Object.fromEntries(Object.entries(selection).filter(([k]) => k !== key));
    const pool = products.filter((p) => subgroups.has(p.subgroupId) && matchesFilters(p.specs, others, known));
    const withValue = pool.filter((p) => hasValue(p.specs, key));
    if (!withValue.length) continue;

    let facet: Facet | null = null;
    if (label.fieldType === "number") {
      const numbers = withValue.map((p) => p.specs[key]).filter((v): v is number => typeof v === "number");
      if (numbers.length) facet = { label: key, kind: "range", min: Math.min(...numbers), max: Math.max(...numbers), unit: label.unit };
    } else if (label.fieldType === "boolean") {
      const count = withValue.filter((p) => p.specs[key] === true).length;
      if (count) facet = { label: key, kind: "boolean", count };
    } else {
      const counts = new Map<string, number>();
      for (const p of withValue) {
        const value = p.specs[key];
        for (const v of Array.isArray(value) ? value : [value]) {
          if (typeof v === "string" && isApproved(key, v)) counts.set(v, (counts.get(v) ?? 0) + 1);
        }
      }
      const order = valueOrder.get(key) ?? [];
      const position = (v: string) => (order.includes(v) ? order.indexOf(v) : order.length);
      const options = [...counts]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => position(a.value) - position(b.value) || a.value.localeCompare(b.value));
      if (options.length) facet = { label: key, kind: "values", options };
    }
    if (facet) ranked.push({ facet, coverage: withValue.length, family: label.family });
  }

  ranked.sort((a, b) => b.coverage - a.coverage || a.family.localeCompare(b.family) || a.facet.label.localeCompare(b.facet.label));
  const facets = ranked.map((r) => r.facet);
  return { facets: facets.slice(0, FACETS_SHOWN), more: facets.slice(FACETS_SHOWN) };
}

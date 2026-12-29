// Products in the catalog: which listed products a catalog query matches, the filters buyers can
// use on them, and how a product's place and specs are shown.
import { prisma, type City, type Prisma } from "@stroybazaar/db";
import { computeFacets, parseFilters, type Facet, type FilterSelection, type Specs, type SubgroupField } from "@stroybazaar/shared";
import { listedProductWhere, pathOf, subgroupIdsUnder, type CatalogTree } from "./nodes";
import { containsPattern, loadSubgroupLabels } from "./subgroups";

/** A product's specs as stored; anything but a JSON object reads as no specs. */
export const specsOf = (value: Prisma.JsonValue): Specs =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Specs) : {};

/** Products whose name, attributes, subgroup name or an approved spec value's name contains `search`. */
export async function searchProductIds(search: string): Promise<string[]> {
  const p = containsPattern(search.trim());
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT pr.id FROM "Product" pr
    WHERE pr.name->>'en' ILIKE ${p} OR pr.name->>'ru' ILIKE ${p} OR pr.name->>'tj' ILIKE ${p}
       OR pr.attributes->>'en' ILIKE ${p} OR pr.attributes->>'ru' ILIKE ${p} OR pr.attributes->>'tj' ILIKE ${p}
       OR pr."subgroupId" IN (
         SELECT id FROM "CatalogNode" WHERE level = 'subgroup'
           AND (name->>'en' ILIKE ${p} OR name->>'ru' ILIKE ${p} OR name->>'tj' ILIKE ${p}))
       OR EXISTS (
         SELECT 1 FROM "LabelValue" v
         WHERE v.status = 'approved'
           AND (v.name->>'en' ILIKE ${p} OR v.name->>'ru' ILIKE ${p} OR v.name->>'tj' ILIKE ${p})
           -- A single choice is stored as a string, a multiple choice as a list: @> matches both.
           AND pr.specs -> v."labelId" @> to_jsonb(v.key))`;
  return rows.map((row) => row.id);
}

export type CatalogProductQuery = {
  nodeId?: string;
  city?: City;
  search?: string;
  supplierId?: string;
  priceMin?: number;
  priceMax?: number;
};

/**
 * Listed products for a catalog query, before label filters (which run in memory, see
 * `cleanFilters`). null when nothing can match, such as an unknown or hidden node.
 *
 * Loading the products and filtering their specs in memory is the point where a search engine
 * slots in once the catalog outgrows it.
 */
export async function catalogProductWhere(query: CatalogProductQuery): Promise<Prisma.ProductWhereInput | null> {
  const and: Prisma.ProductWhereInput[] = [listedProductWhere(query.city)];
  if (query.nodeId) {
    const subgroupIds = await subgroupIdsUnder(query.nodeId, { visibleOnly: true });
    if (!subgroupIds.length) return null;
    and.push({ subgroupId: { in: subgroupIds } });
  }
  if (query.search) and.push({ id: { in: await searchProductIds(query.search) } });
  if (query.supplierId) and.push({ supplierId: query.supplierId });
  if (query.priceMin !== undefined || query.priceMax !== undefined) and.push({ price: { gte: query.priceMin, lte: query.priceMax } });
  return { AND: and };
}

/**
 * A filter link as a selection the products in view can be matched against. Labels that none of
 * `subgroupIds` (the subgroups in view) has, values that aren't approved (unknown, pending or
 * retired) and selections that don't fit the label's kind are dropped, so an old or edited link
 * never fails or empties a list the facets would offer options on. The returned labels are the
 * ones left: a product without a value for one of them doesn't match.
 */
export async function cleanFilters(
  text: string | undefined,
  subgroupIds: string[],
): Promise<{ selection: FilterSelection; labels: Map<string, Pick<SubgroupField, "key">> }> {
  const wanted = parseFilters(text);
  const selection: FilterSelection = {};
  const keys = Object.keys(wanted);
  if (keys.length && subgroupIds.length) {
    const labels = await prisma.label.findMany({
      where: { id: { in: keys }, subgroupLabels: { some: { subgroupId: { in: subgroupIds } } } },
      include: { values: { where: { status: "approved" }, select: { key: true } } },
    });
    for (const label of labels) {
      const want = wanted[label.id]!;
      if (label.fieldType === "single" || label.fieldType === "multi") {
        const approved = new Set(label.values.map((v) => v.key));
        const values = Array.isArray(want) ? want.filter((v) => approved.has(v)) : [];
        if (values.length) selection[label.id] = values;
      } else if (label.fieldType === "number") {
        if (want !== true && !Array.isArray(want)) selection[label.id] = want;
      } else if (label.fieldType === "boolean") {
        if (want === true) selection[label.id] = true;
      }
    }
  }
  return { selection, labels: new Map(Object.keys(selection).map((key) => [key, { key }])) };
}

/** The subgroups of some products, for `cleanFilters`. */
export const subgroupIdsOf = (products: { subgroupId: string | null }[]) => [
  ...new Set(products.flatMap((p) => (p.subgroupId ? [p.subgroupId] : []))),
];

/** Whether a price is within an optional range. */
export const inPriceRange = (price: Prisma.Decimal | number, min?: number, max?: number) =>
  (min === undefined || Number(price) >= min) && (max === undefined || Number(price) <= max);

/** The price range of some products, when they are all sold in the same unit (prices in different units don't compare). */
export function priceRange(products: { price: Prisma.Decimal | number; unitId: string | null }[]): { min: number; max: number; unitId: string } | null {
  const units = new Set(products.map((p) => p.unitId));
  const [unitId] = units;
  if (!products.length || units.size !== 1 || !unitId) return null;
  const prices = products.map((p) => Number(p.price));
  return { min: Math.min(...prices), max: Math.max(...prices), unitId };
}

type Json = Prisma.JsonValue;
export type FacetOut =
  | { label: string; name: Json; family: string; kind: "values"; options: { value: string; name: Json; count: number }[] }
  | { label: string; name: Json; family: string; kind: "range"; min: number; max: number; unit: string | null }
  | { label: string; name: Json; family: string; kind: "boolean"; count: number };

/** The facets for some products, with label and value names. */
export async function catalogFacets(
  products: { subgroupId: string | null; specs: Json }[],
  selection: FilterSelection,
): Promise<{ facets: FacetOut[]; more: FacetOut[] }> {
  const placed = products.flatMap((p) => (p.subgroupId ? [{ subgroupId: p.subgroupId, specs: specsOf(p.specs) }] : []));
  const rows = await loadSubgroupLabels([...new Set(placed.map((p) => p.subgroupId))]);
  const labelsBySubgroup = new Map([...rows].map(([id, list]) => [id, list.map((r) => r.field)]));
  const labels = new Map([...rows.values()].flat().map((r) => [r.label.id, r.label]));
  const approved = await prisma.labelValue.findMany({ where: { labelId: { in: [...labels.keys()] }, status: "approved" } });
  const valueNames = new Map(approved.map((v) => [`${v.labelId}:${v.key}`, v.name]));

  const { facets, more } = computeFacets(placed, labelsBySubgroup, selection, (label, value) => valueNames.has(`${label}:${value}`));
  const describe = (facet: Facet): FacetOut => {
    const label = labels.get(facet.label)!;
    const base = { label: facet.label, name: label.name, family: label.family };
    if (facet.kind === "values") {
      return { ...base, kind: "values", options: facet.options.map((o) => ({ ...o, name: valueNames.get(`${facet.label}:${o.value}`)! })) };
    }
    if (facet.kind === "range") return { ...base, kind: "range", min: facet.min, max: facet.max, unit: facet.unit };
    return { ...base, kind: "boolean", count: facet.count };
  };
  return { facets: facets.map(describe), more: more.map(describe) };
}

export type SpecDisplay = {
  label: string;
  name: Json;
  family: string;
  fieldType: SubgroupField["fieldType"];
  unit: string | null;
  values?: { key: string; name: Json }[];
  number?: number;
  boolean?: boolean;
  text?: string;
};
export type CatalogDisplay = { path: { id: string; name: Json }[]; specs: SpecDisplay[]; unitName: Json | null };

/** What a product row needs loaded to show its unit (see `unitNameOf`). */
export const unitNameInclude = { sellUnit: { select: { name: true } } } satisfies Prisma.ProductInclude;

/**
 * A product's unit as carts, quote requests and orders show it: its selling unit's name, else the
 * free text it had before selling units (a product the catalog import has not moved in yet).
 */
export const unitNameOf = (product: { sellUnit: { name: Json } | null; legacyUnit: Json | null }): Json =>
  product.sellUnit?.name ?? product.legacyUnit ?? { en: "", ru: "", tj: "" };

type RfqItemRow = {
  productId: string | null;
  product: ({ name: Json } & Parameters<typeof unitNameOf>[0]) | null;
  customName: string | null;
  customUnit: string | null;
  description: string | null;
};

/**
 * A quote request's item as every app shows it. One the buyer typed has an empty `productId`, which
 * apps from before such items can still read, and its text stands for all three languages.
 */
export function rfqItemDisplay(item: RfqItemRow): { productId: string; name: Json; unit: Json; custom: boolean; description: string | null } {
  if (item.product) {
    return { productId: item.productId!, name: item.product.name, unit: unitNameOf(item.product), custom: false, description: null };
  }
  const same = (value: string | null) => ({ en: value ?? "", ru: value ?? "", tj: value ?? "" });
  return { productId: "", name: same(item.customName), unit: same(item.customUnit), custom: true, description: item.description };
}

/**
 * For each product, in order: where its subgroup sits in the catalog, the specs its page shows (the
 * subgroup's shown-on-page labels that have a value, by family then the subgroup's order) and its unit's
 * name. A value is shown with its name whatever its status, so a supplier's pending suggestion
 * reads as they wrote it.
 */
export async function catalogDisplay(products: { subgroupId: string | null; unitId: string | null; specs: Json }[]): Promise<CatalogDisplay[]> {
  const subgroupIds = [...new Set(products.map((p) => p.subgroupId).filter((id): id is string => !!id))];
  const unitIds = [...new Set(products.map((p) => p.unitId).filter((id): id is string => !!id))];
  const subgroups = subgroupIds.length ? await prisma.catalogNode.findMany({ where: { id: { in: subgroupIds } } }) : [];
  const ancestorIds = [...new Set(subgroups.flatMap((t) => t.ancestorIds))];
  const ancestors = ancestorIds.length ? await prisma.catalogNode.findMany({ where: { id: { in: ancestorIds } } }) : [];
  const tree: CatalogTree = { byId: new Map([...subgroups, ...ancestors].map((n) => [n.id, n])), children: new Map() };
  const units = new Map((unitIds.length ? await prisma.sellUnit.findMany({ where: { id: { in: unitIds } } }) : []).map((u) => [u.id, u.name]));
  const labelRows = await loadSubgroupLabels(subgroupIds);

  const used = products.flatMap((p) => Object.entries(specsOf(p.specs)).flatMap(([label, v]) => (Array.isArray(v) ? v : [v]).map((value) => ({ label, value }))));
  const keys = [...new Set(used.flatMap((u) => (typeof u.value === "string" ? [u.value] : [])))];
  const values = keys.length
    ? await prisma.labelValue.findMany({ where: { labelId: { in: [...new Set(used.map((u) => u.label))] }, key: { in: keys } } })
    : [];
  const valueName = new Map(values.map((v) => [`${v.labelId}:${v.key}`, v.name]));
  const familyOrder = (f: string) => Number(f.slice(1));

  return products.map((product) => {
    const subgroup = product.subgroupId ? tree.byId.get(product.subgroupId) : undefined;
    const specs = specsOf(product.specs);
    const shown = (product.subgroupId ? labelRows.get(product.subgroupId) ?? [] : [])
      .filter((r) => r.field.shownOnPage && specs[r.label.id] !== undefined)
      .sort((a, b) => familyOrder(a.label.family) - familyOrder(b.label.family) || a.field.sortOrder - b.field.sortOrder);
    return {
      path: subgroup ? pathOf(tree, subgroup).map((n) => ({ id: n.id, name: n.name })) : [],
      unitName: (product.unitId && units.get(product.unitId)) || null,
      specs: shown.map(({ label }) => {
        const value = specs[label.id]!;
        const item: SpecDisplay = { label: label.id, name: label.name, family: label.family, fieldType: label.fieldType, unit: label.unit };
        if (label.fieldType === "single" || label.fieldType === "multi") {
          const list = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === "string");
          item.values = list.map((key) => ({ key, name: valueName.get(`${label.id}:${key}`) ?? { en: key, ru: key, tj: key } }));
        } else if (label.fieldType === "number" && typeof value === "number") item.number = value;
        else if (label.fieldType === "boolean" && typeof value === "boolean") item.boolean = value;
        else if (typeof value === "string") item.text = value;
        return item;
      }),
    };
  });
}

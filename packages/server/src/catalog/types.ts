// Product types: finding one by name, and the labels a type uses.
import { prisma, Prisma, type CatalogNode, type Label, type LabelValue, type ProductTypeLabel } from "@stroybazaar/db";
import type { TypeLabel } from "@stroybazaar/shared";
import { isVisible, loadTree, pathOf, type CatalogTree } from "./nodes";

/** A LIKE pattern matching `text` anywhere, with its wildcards taken literally. */
export const containsPattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Product types buyers can see whose name contains every word of `q`, in any order, in any
 * language and letter case ("цемент портланд" finds Портландцемент).
 */
export async function searchProductTypes(
  q: string,
  limit = 20,
  tree?: CatalogTree,
): Promise<{ node: CatalogNode; path: CatalogNode[] }[]> {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 10);
  if (!words.length) return [];
  const each = words.map((word) => {
    const p = containsPattern(word);
    return Prisma.sql`(name->>'en' ILIKE ${p} OR name->>'ru' ILIKE ${p} OR name->>'tj' ILIKE ${p})`;
  });
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "CatalogNode"
    WHERE level = 'productType' AND "linkToId" IS NULL AND hidden = false
      AND ${Prisma.join(each, " AND ")}
    ORDER BY name->>'en'`;
  if (!rows.length) return [];
  const t = tree ?? (await loadTree());
  return rows
    .map((row) => t.byId.get(row.id))
    .filter((node): node is CatalogNode => !!node && isVisible(t, node))
    .slice(0, limit)
    .map((node) => ({ node, path: pathOf(t, node) }));
}

export type TypeLabelRow = { label: Label; values: LabelValue[]; typeLabel: TypeLabel };

function toTypeLabel(row: ProductTypeLabel, label: Label, values: LabelValue[]): TypeLabel {
  return {
    key: label.id,
    family: label.family,
    fieldType: label.fieldType,
    unit: label.unit,
    requirement: row.requirement,
    condition: row.conditionLabel && row.conditionValue ? { label: row.conditionLabel, value: row.conditionValue } : null,
    values: values.map((v) => v.key),
    allowSuggestions: label.allowSuggestions,
    filter: row.filter,
    shownOnPage: row.shownOnPage,
    sortOrder: row.sortOrder,
  };
}

/**
 * The labels of several product types, in each type's order. A label's `values` are the approved
 * values the type offers (all of the label's when the type names none), then the given supplier's
 * own pending suggestions for that label.
 */
export async function loadTypeLabels(typeIds: string[], opts: { supplierId?: string } = {}): Promise<Map<string, TypeLabelRow[]>> {
  const result = new Map<string, TypeLabelRow[]>();
  if (!typeIds.length) return result;
  const rows = await prisma.productTypeLabel.findMany({
    where: { productTypeId: { in: typeIds } },
    orderBy: [{ sortOrder: "asc" }, { labelId: "asc" }],
  });
  const labels = await prisma.label.findMany({
    where: { id: { in: [...new Set(rows.map((r) => r.labelId))] } },
    include: {
      values: {
        where: { OR: [{ status: "approved" }, ...(opts.supplierId ? [{ status: "pending" as const, suggestedBySupplierId: opts.supplierId }] : [])] },
        orderBy: [{ sortOrder: "asc" }, { key: "asc" }],
      },
    },
  });
  const byId = new Map(labels.map((l) => [l.id, l]));
  for (const row of rows) {
    const label = byId.get(row.labelId);
    if (!label) continue;
    const { values: all, ...plain } = label;
    const approved = all.filter((v) => v.status === "approved" && (!row.values.length || row.values.includes(v.key)));
    const values = [...approved, ...all.filter((v) => v.status === "pending")];
    result.set(row.productTypeId, [...(result.get(row.productTypeId) ?? []), { label: plain, values, typeLabel: toTypeLabel(row, plain, values) }]);
  }
  return result;
}

export async function typeLabels(productTypeId: string, opts: { supplierId?: string } = {}): Promise<TypeLabelRow[]> {
  return (await loadTypeLabels([productTypeId], opts)).get(productTypeId) ?? [];
}

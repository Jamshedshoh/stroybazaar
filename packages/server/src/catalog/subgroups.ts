// Subgroups, where products sit: finding one by its words, and the fields (labels) it uses.
import { prisma, Prisma, type CatalogNode, type Label, type LabelValue, type SubgroupLabel } from "@stroybazaar/db";
import type { SubgroupField } from "@stroybazaar/shared";
import { isVisible, loadTree, pathOf, treeOrder, type CatalogTree } from "./nodes";

/** A LIKE pattern matching `text` anywhere, with its wildcards taken literally. */
export const containsPattern = (text: string) => `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * Subgroups buyers can see in which every word of `q` is found, in any order, language and letter
 * case: in the subgroup's name, its group's or category's, or the name of a kind it offers (a value
 * of one of its P1 choice labels, so "портландцемент" finds Cements). Subgroups whose names hold
 * every word come first, then those found through a kind; each in tree order. Never shortcuts.
 */
export async function searchSubgroups(q: string, limit = 20, tree?: CatalogTree): Promise<{ node: CatalogNode; path: CatalogNode[] }[]> {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 10);
  if (!words.length) return [];
  const patterns = words.map(containsPattern);
  const inNames = patterns.map((p) => Prisma.sql`names.text ILIKE ${p}`);
  const anywhere = patterns.map((p) => Prisma.sql`(names.text ILIKE ${p} OR coalesce(kinds.text, '') ILIKE ${p})`);
  const rows = await prisma.$queryRaw<{ id: string; byName: boolean }[]>`
    WITH subgroup AS (
      SELECT id, "ancestorIds" FROM "CatalogNode" WHERE level = 'subgroup' AND "linkToId" IS NULL AND hidden = false
    ),
    names AS (
      SELECT s.id, string_agg(concat_ws(' ', n.name->>'en', n.name->>'ru', n.name->>'tj'), ' ') AS text
      FROM subgroup s JOIN "CatalogNode" n ON n.id = s.id OR n.id = ANY(s."ancestorIds")
      GROUP BY s.id
    ),
    kinds AS (
      SELECT f."subgroupId" AS id, string_agg(concat_ws(' ', v.name->>'en', v.name->>'ru', v.name->>'tj'), ' ') AS text
      FROM "SubgroupLabel" f
      JOIN "Label" l ON l.id = f."labelId" AND l.family = 'P1' AND l."fieldType" IN ('single', 'multi')
      JOIN "LabelValue" v ON v."labelId" = l.id AND v.status = 'approved' AND (cardinality(f.values) = 0 OR v.key = ANY(f.values))
      GROUP BY f."subgroupId"
    )
    SELECT names.id, (${Prisma.join(inNames, " AND ")}) AS "byName"
    FROM names LEFT JOIN kinds ON kinds.id = names.id
    WHERE ${Prisma.join(anywhere, " AND ")}`;
  if (!rows.length) return [];
  const t = tree ?? (await loadTree());
  const byName = new Map(rows.map((row) => [row.id, row.byName]));
  const order = treeOrder(t);
  return rows
    .map((row) => t.byId.get(row.id))
    .filter((node): node is CatalogNode => !!node && isVisible(t, node))
    .sort((a, b) => Number(byName.get(b.id)) - Number(byName.get(a.id)) || order(a, b))
    .slice(0, limit)
    .map((node) => ({ node, path: pathOf(t, node) }));
}

export type SubgroupFieldRow = { label: Label; values: LabelValue[]; field: SubgroupField };

function toField(row: SubgroupLabel, label: Label, values: LabelValue[]): SubgroupField {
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
 * The fields of several subgroups, in each subgroup's order. A field's `values` are the approved
 * values the subgroup offers (all of the label's when it names none), then the given supplier's
 * own pending suggestions for that label.
 */
export async function loadSubgroupLabels(subgroupIds: string[], opts: { supplierId?: string } = {}): Promise<Map<string, SubgroupFieldRow[]>> {
  const result = new Map<string, SubgroupFieldRow[]>();
  if (!subgroupIds.length) return result;
  const rows = await prisma.subgroupLabel.findMany({
    where: { subgroupId: { in: subgroupIds } },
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
    result.set(row.subgroupId, [...(result.get(row.subgroupId) ?? []), { label: plain, values, field: toField(row, plain, values) }]);
  }
  return result;
}

export async function subgroupLabels(subgroupId: string, opts: { supplierId?: string } = {}): Promise<SubgroupFieldRow[]> {
  return (await loadSubgroupLabels([subgroupId], opts)).get(subgroupId) ?? [];
}

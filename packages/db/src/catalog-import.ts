// The add-only catalog import. After the first import admins own the catalog: an entry already in
// the database is never changed, hidden or deleted, so admins' edits survive every later import.
// A subgroup's labels are imported only with the subgroup itself, so a label an admin removed from
// a subgroup is not brought back. Then products from before the catalog get their subgroup and unit.
import type { Prisma, PrismaClient } from "@prisma/client";
import { readCatalog, type NodeRow } from "./catalog-files";
import { mapLegacyProducts } from "./catalog-legacy";

export type CatalogImportResult = {
  added: Record<"nodes" | "labels" | "values" | "units" | "subgroupLabels", number>;
  /** Pre-catalog products that got a subgroup, and that got a selling unit. */
  legacy: { products: number; units: number };
};

export async function importCatalog(
  prisma: PrismaClient,
  options: { dir: string; batches?: number[] | "all" },
): Promise<CatalogImportResult> {
  // Read and check everything first: a broken file writes nothing.
  const rows = readCatalog(options.dir, options.batches);

  return prisma.$transaction(
    async (tx) => {
      const added: CatalogImportResult["added"] = { nodes: 0, labels: 0, values: 0, units: 0, subgroupLabels: 0 };

      const haveUnits = new Set((await tx.sellUnit.findMany({ select: { id: true } })).map((u) => u.id));
      const units = rows.units.filter((u) => !haveUnits.has(u.id));
      added.units = (await tx.sellUnit.createMany({ data: units.map((u) => ({ ...u, imported: true })) })).count;

      const haveLabels = new Set((await tx.label.findMany({ select: { id: true } })).map((l) => l.id));
      const labels = rows.labels.filter((l) => !haveLabels.has(l.id));
      added.labels = (
        await tx.label.createMany({
          data: labels.map((l) => ({ ...l, description: l.description ?? undefined, imported: true }) satisfies Prisma.LabelCreateManyInput),
        })
      ).count;

      const haveValues = new Set((await tx.labelValue.findMany({ select: { labelId: true, key: true } })).map((v) => `${v.labelId}:${v.key}`));
      const values = rows.values.filter((v) => !haveValues.has(`${v.labelId}:${v.key}`));
      added.values = (await tx.labelValue.createMany({ data: values.map((v) => ({ ...v, imported: true })) })).count;

      // Nodes, level by level so parents exist first. A new node's ancestors come from its parent
      // as it is in the database now, in case an admin moved the parent.
      const existing = new Map(
        (await tx.catalogNode.findMany({ select: { id: true, ancestorIds: true } })).map((n) => [n.id, n.ancestorIds] as const),
      );
      const newNodes = rows.nodes.filter((n) => !existing.has(n.id));
      const ancestors = new Map(existing);
      const levels: NodeRow["level"][] = ["category", "group", "subgroup"];
      for (const level of levels) {
        const batch = newNodes.filter((n) => n.level === level);
        if (!batch.length) continue;
        const data = batch.map(({ linkToId: _shortcut, batch: _batch, ...node }) => {
          const ancestorIds = node.parentId ? [...(ancestors.get(node.parentId) ?? []), node.parentId] : [];
          ancestors.set(node.id, ancestorIds);
          return { ...node, ancestorIds, imported: true } satisfies Prisma.CatalogNodeCreateManyInput;
        });
        added.nodes += (await tx.catalogNode.createMany({ data })).count;
      }
      // Shortcuts point anywhere in the tree, so they are linked once every node exists.
      for (const node of newNodes.filter((n) => n.linkToId)) {
        await tx.catalogNode.update({ where: { id: node.id }, data: { linkToId: node.linkToId } });
      }

      const newSubgroups = new Set(newNodes.filter((n) => n.level === "subgroup" && !n.linkToId).map((n) => n.id));
      added.subgroupLabels = (await tx.subgroupLabel.createMany({ data: rows.subgroupLabels.filter((t) => newSubgroups.has(t.subgroupId)) })).count;
      return { added, legacy: await mapLegacyProducts(tx) };
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
}

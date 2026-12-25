import { prisma } from "@stroybazaar/db";
import { getNodeWithPath, isVisible, loadTree, notFound, searchSubgroups, subgroupLabels, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { SupplierHeader, supplierIdOf } from "../supplier";

type Localized = z.input<typeof S.LocalizedText>;
const text = (value: unknown) => value as Localized;
const ref = (node: { id: string; name: unknown }) => ({ id: node.id, name: text(node.name) });

/** What suppliers classify products with: subgroups, their fields, and selling units. */
export function registerCatalogRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/nodes",
    tags: ["Catalog"],
    summary: "Browse the catalog to the subgroup a product belongs in",
    description:
      "The children of `parentId` (the categories without it), in sort order: every level as it is, empty ones included, hidden ones left out. A shortcut answers with the id and level of the node it points at, under its own name. Pick a subgroup; open a category or group.",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({ parentId: z.string().min(1).optional().openapi({ example: "building-materials" }) }),
    response: { status: 200, description: "OK.", schema: z.array(S.SupplierCatalogNode) },
    errors: [403, 404, 409],
    handler: async ({ user, headers, query }) => {
      supplierIdOf(user, headers);
      const tree = await loadTree();
      const parent = query.parentId ? tree.byId.get(query.parentId) : null;
      if (parent === undefined || (parent && (parent.linkToId || !isVisible(tree, parent)))) throw notFound("Catalog node");
      return (tree.children.get(parent?.id ?? null) ?? []).flatMap((child) => {
        const target = child.linkToId ? tree.byId.get(child.linkToId) : child;
        if (!target || !isVisible(tree, child) || !isVisible(tree, target)) return [];
        return [{ id: target.id, name: text(child.name), level: target.level, fallback: target.fallback }];
      });
    },
  });

  api.route({
    method: "get",
    path: "/catalog/subgroups",
    tags: ["Catalog"],
    summary: "Find subgroups by their words",
    description:
      "Every word must be found, in any order, language and letter case: in the subgroup's name, its group's or category's, or the name of a kind it offers. Subgroups named by every word come first. Hidden subgroups are not offered.",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({ search: z.string().trim().min(1).max(100) }),
    response: { status: 200, description: "OK, at most 20.", schema: z.array(S.SubgroupMatch) },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      supplierIdOf(user, headers);
      return (await searchSubgroups(query.search)).map(({ node, path }) => ({
        ...ref(node),
        path: path.map(ref),
        fallback: node.fallback,
      }));
    },
  });

  api.route({
    method: "get",
    path: "/catalog/subgroups/{subgroupId}",
    tags: ["Catalog"],
    summary: "Get a subgroup with the fields its products are described by",
    access: "authenticated",
    headers: SupplierHeader,
    params: z.object({ subgroupId: z.string().min(1).openapi({ example: "cements" }) }),
    response: { status: 200, description: "OK.", schema: S.SupplierSubgroup },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const supplierId = supplierIdOf(user, headers);
      const found = await getNodeWithPath(params.subgroupId);
      // A hidden subgroup is still served, so products already in it can be edited.
      if (!found || found.node.level !== "subgroup" || found.node.linkToId) throw notFound("Subgroup");
      const labels = await subgroupLabels(found.node.id, { supplierId });
      return {
        ...ref(found.node),
        path: found.path.map(ref),
        fallback: found.node.fallback,
        labels: labels.map(({ label, values, field }) => ({
          ...field,
          name: text(label.name),
          description: label.description === null ? null : text(label.description),
          values: values.map((v) => ({ key: v.key, name: text(v.name), status: v.status === "pending" ? ("pending" as const) : ("approved" as const) })),
        })),
      };
    },
  });

  api.route({
    method: "get",
    path: "/units",
    tags: ["Catalog"],
    summary: "List the units products are sold in",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK, in sort order.", schema: z.array(S.SellUnit) },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      supplierIdOf(user, headers);
      const units = await prisma.sellUnit.findMany({ where: { hidden: false }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
      return units.map((u) => ({ id: u.id, name: text(u.name), aliases: u.aliases }));
    },
  });
}

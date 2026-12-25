import { prisma, Prisma, type CatalogNode } from "@stroybazaar/db";
import { mediaStore, objectId } from "@stroybazaar/media-store";
import { conflict, loadTree, notFound, unprocessable, z, type ApiRouter, type CatalogTree } from "@stroybazaar/server";
import { parseIcon } from "@stroybazaar/shared";
import * as C from "../catalog-schemas";

type Localized = z.input<typeof C.AdminNode>["name"];
type Language = "en" | "ru" | "tj";
const text = (value: Prisma.JsonValue) => value as Localized;
const LEVELS = ["category", "group", "subgroup"] as const;
/** What comes under a node (categories at the root); nothing comes under a subgroup. */
const childLevel = (level: CatalogNode["level"] | null) => (level === null ? "category" : LEVELS[LEVELS.indexOf(level) + 1]);

/** A built-in icon, a library image or null; anything else answers 422 UNKNOWN_ICON. */
async function assertIcon(icon: string | null | undefined) {
  if (icon === undefined || icon === null) return;
  const parsed = parseIcon(icon);
  const ok =
    parsed?.kind === "builtin" ||
    (parsed?.kind === "media" && !!(await (await mediaStore()).media.findOne({ _id: objectId(parsed.id)!, kind: "library" })));
  if (!ok) throw unprocessable("UNKNOWN_ICON", "Choose a built-in icon or an image from the media library.");
}

/** Products of any state at each node: at its own subgroup and every ancestor. */
async function productCounts(tree: CatalogTree): Promise<Map<string, number>> {
  const groups = await prisma.product.groupBy({ by: ["subgroupId"], where: { subgroupId: { not: null } }, _count: { _all: true } });
  const counts = new Map<string, number>();
  for (const group of groups) {
    const subgroup = tree.byId.get(group.subgroupId!);
    for (const id of subgroup ? [subgroup.id, ...subgroup.ancestorIds] : []) counts.set(id, (counts.get(id) ?? 0) + group._count._all);
  }
  return counts;
}

function serializeNode(node: CatalogNode, tree: CatalogTree, counts: Map<string, number>): z.input<typeof C.AdminNode> {
  return {
    id: node.id,
    level: node.level,
    name: text(node.name),
    icon: node.icon,
    sortOrder: node.sortOrder,
    hidden: node.hidden,
    passThrough: node.passThrough,
    showOnHome: node.showOnHome,
    fallback: node.fallback,
    linkToId: node.linkToId,
    imported: node.imported,
    needsReview: node.needsReview as Language[],
    childCount: tree.children.get(node.id)?.length ?? 0,
    productCount: counts.get(node.id) ?? 0,
  };
}

/** Every level, root first, ending with the node. */
const fullPath = (tree: CatalogTree, node: CatalogNode) =>
  [...node.ancestorIds.map((id) => tree.byId.get(id)).filter((n): n is CatalogNode => !!n), node].map((n) => ({ id: n.id, name: text(n.name) }));

const nextSortOrder = async (where: Prisma.CatalogNodeWhereInput) =>
  ((await prisma.catalogNode.aggregate({ where, _max: { sortOrder: true } }))._max.sortOrder ?? -1) + 1;

async function nodePayload(id: string) {
  const tree = await loadTree();
  return serializeNode(tree.byId.get(id)!, tree, await productCounts(tree));
}

const without = (list: string[], remove: Language[] | undefined) => (remove ? list.filter((l) => !remove.includes(l as Language)) : undefined);

export function registerCatalogNodeRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/nodes",
    tags: ["Catalog"],
    summary: "List a node's children, or find nodes",
    description: "Every node, hidden and empty ones included; pass-through levels are shown as they are.",
    access: ["admin"],
    query: C.ListNodesQuery,
    response: { status: 200, description: "OK, in sort order (matches by name).", schema: z.array(C.AdminNodeListItem) },
    handler: async ({ query }) => {
      const tree = await loadTree();
      const counts = await productCounts(tree);
      let nodes: CatalogNode[];
      if (query.search) {
        const p = `%${query.search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        const rows = await prisma.$queryRaw<{ id: string }[]>`
          SELECT id FROM "CatalogNode"
          WHERE id ILIKE ${p} OR name->>'en' ILIKE ${p} OR name->>'ru' ILIKE ${p} OR name->>'tj' ILIKE ${p}
          ORDER BY name->>'en', id LIMIT 50`;
        nodes = rows.map((r) => tree.byId.get(r.id)!).filter(Boolean);
      } else {
        nodes = tree.children.get(query.parentId ?? null) ?? [];
      }
      return nodes.map((node) => ({ ...serializeNode(node, tree, counts), path: fullPath(tree, node) }));
    },
  });

  api.route({
    method: "get",
    path: "/catalog/nodes/{nodeId}",
    tags: ["Catalog"],
    summary: "Get a node with its path and children",
    access: ["admin"],
    params: C.NodeParams,
    response: { status: 200, description: "OK.", schema: C.AdminNodePage },
    errors: [404],
    handler: async ({ params }) => {
      const tree = await loadTree();
      const node = tree.byId.get(params.nodeId);
      if (!node) throw notFound("Catalog node");
      const counts = await productCounts(tree);
      return {
        node: serializeNode(node, tree, counts),
        path: fullPath(tree, node),
        children: (tree.children.get(node.id) ?? []).map((child) => serializeNode(child, tree, counts)),
      };
    },
  });

  api.route({
    method: "post",
    path: "/catalog/nodes",
    tags: ["Catalog"],
    summary: "Add a node or a shortcut",
    access: ["admin"],
    body: C.CreateNodeRequest,
    response: { status: 201, description: "Created.", schema: C.AdminNode },
    errors: [409, 422],
    handler: async ({ body }) => {
      const tree = await loadTree();
      if (tree.byId.has(body.id)) throw conflict("KEY_TAKEN", `"${body.id}" is already used in the catalog.`);
      const parent = body.parentId === null ? null : tree.byId.get(body.parentId);
      if (parent === undefined) throw unprocessable("UNKNOWN_PARENT", `Node "${body.parentId}" does not exist.`);
      if (parent?.linkToId || body.level !== childLevel(parent?.level ?? null)) {
        throw unprocessable("WRONG_LEVEL", `Under ${parent ? `"${parent.id}" (${parent.level})` : "the root"} comes a ${childLevel(parent?.level ?? null) ?? "nothing"}.`);
      }
      if (body.linkToId !== undefined) {
        const target = tree.byId.get(body.linkToId);
        const loops = !!parent && (target?.id === parent.id || parent.ancestorIds.includes(body.linkToId));
        if (!parent || !target || target.linkToId || loops) {
          throw unprocessable("BAD_SHORTCUT", "A shortcut sits in a category or group and points at an existing node that is not another shortcut or above it.");
        }
      }
      await assertIcon(body.icon);
      try {
        await prisma.catalogNode.create({
          data: {
            id: body.id,
            level: body.level,
            parentId: parent?.id ?? null,
            ancestorIds: parent ? [...parent.ancestorIds, parent.id] : [],
            name: body.name,
            icon: body.icon ?? null,
            sortOrder: body.sortOrder ?? (await nextSortOrder({ parentId: parent?.id ?? null })),
            linkToId: body.linkToId ?? null,
            imported: false,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw conflict("KEY_TAKEN", `"${body.id}" is already used.`);
        throw error;
      }
      return nodePayload(body.id);
    },
  });

  api.route({
    method: "patch",
    path: "/catalog/nodes/{nodeId}",
    tags: ["Catalog"],
    summary: "Edit, flag, review or move a node",
    access: ["admin"],
    params: C.NodeParams,
    body: C.UpdateNodeRequest,
    response: { status: 200, description: "Updated.", schema: C.AdminNode },
    errors: [404, 422],
    handler: async ({ params, body }) => {
      const tree = await loadTree();
      const node = tree.byId.get(params.nodeId);
      if (!node) throw notFound("Catalog node");
      if (body.passThrough && !["category", "group", "subgroup"].includes(node.level)) {
        throw unprocessable("WRONG_LEVEL", "Only categories, groups and subgroups can be passed through.");
      }
      if (body.fallback && (node.level !== "subgroup" || node.linkToId)) throw unprocessable("WRONG_LEVEL", "Only a subgroup can be the catch-all.");
      await assertIcon(body.icon);

      const { reviewed, parentId, ...fields } = body;
      const moving = parentId !== undefined && parentId !== node.parentId;
      const parent = moving ? tree.byId.get(parentId) : undefined;
      if (moving) {
        const fits = parent && !parent.linkToId && childLevel(parent.level) === node.level;
        if (!fits || parent.id === node.id || parent.ancestorIds.includes(node.id)) {
          throw unprocessable("BAD_MOVE", "Move it under a node one level up that is not itself or below it.");
        }
      }
      await prisma.$transaction(async (tx) => {
        const data: Prisma.CatalogNodeUpdateInput = { ...fields, needsReview: without(node.needsReview, reviewed) };
        if (moving && parent) {
          const prefix = [...parent.ancestorIds, parent.id];
          data.parent = { connect: { id: parent.id } };
          data.ancestorIds = prefix;
          data.sortOrder = fields.sortOrder ?? (await nextSortOrder({ parentId: parent.id }));
          // Every descendant keeps its path below this node and takes the new one above it.
          await tx.$executeRaw`
            UPDATE "CatalogNode"
            SET "ancestorIds" = ${prefix}::text[] || "ancestorIds"[array_position("ancestorIds", ${node.id}::text):]
            WHERE ${node.id}::text = ANY("ancestorIds")`;
        }
        await tx.catalogNode.update({ where: { id: node.id }, data });
      });
      return nodePayload(node.id);
    },
  });

  api.route({
    method: "delete",
    path: "/catalog/nodes/{nodeId}",
    tags: ["Catalog"],
    summary: "Delete a node an admin made",
    description: "Only for nodes with no children, no products and no shortcut pointing at them; imported ones are hidden instead.",
    access: ["admin"],
    params: C.NodeParams,
    response: { status: 204, description: "Deleted." },
    errors: [404, 409],
    handler: async ({ params }) => {
      const node = await prisma.catalogNode.findUnique({
        where: { id: params.nodeId },
        include: { _count: { select: { children: true, products: true, shortcuts: true } } },
      });
      if (!node) throw notFound("Catalog node");
      if (node.imported || node._count.children || node._count.products || node._count.shortcuts) {
        throw conflict("NODE_IN_USE", node.imported ? "Imported nodes can be hidden, not deleted." : "It still has children, products or shortcuts.");
      }
      await prisma.catalogNode.delete({ where: { id: node.id } });
    },
  });

  registerUnitAndReviewRoutes(api);
}

async function unitPayload(where?: Prisma.SellUnitWhereInput): Promise<z.input<typeof C.AdminUnit>[]> {
  const units = await prisma.sellUnit.findMany({ where, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const counts = await prisma.product.groupBy({ by: ["unitId"], where: { unitId: { in: units.map((u) => u.id) } }, _count: { _all: true } });
  const byUnit = new Map(counts.map((c) => [c.unitId, c._count._all]));
  return units.map((u) => ({
    id: u.id,
    name: text(u.name),
    aliases: u.aliases,
    sortOrder: u.sortOrder,
    hidden: u.hidden,
    imported: u.imported,
    needsReview: u.needsReview as Language[],
    productCount: byUnit.get(u.id) ?? 0,
  }));
}

const normalizeAliases = (aliases: string[] | undefined) => aliases && [...new Set(aliases.map((a) => a.trim().toLowerCase()))];

function registerUnitAndReviewRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/units",
    tags: ["Catalog"],
    summary: "List selling units",
    access: ["admin"],
    response: { status: 200, description: "OK, hidden ones included.", schema: z.array(C.AdminUnit) },
    handler: () => unitPayload(),
  });

  api.route({
    method: "post",
    path: "/catalog/units",
    tags: ["Catalog"],
    summary: "Add a selling unit",
    access: ["admin"],
    body: C.CreateUnitRequest,
    response: { status: 201, description: "Created.", schema: C.AdminUnit },
    errors: [409],
    handler: async ({ body }) => {
      if (await prisma.sellUnit.findUnique({ where: { id: body.id } })) throw conflict("KEY_TAKEN", `Unit "${body.id}" exists.`);
      const last = (await prisma.sellUnit.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? -1;
      await prisma.sellUnit.create({
        data: { id: body.id, name: body.name, aliases: normalizeAliases(body.aliases) ?? [], sortOrder: body.sortOrder ?? last + 1, imported: false },
      });
      return (await unitPayload({ id: body.id }))[0]!;
    },
  });

  api.route({
    method: "patch",
    path: "/catalog/units/{unitId}",
    tags: ["Catalog"],
    summary: "Rename, reorder, hide or review a selling unit",
    access: ["admin"],
    params: C.UnitParams,
    body: C.UpdateUnitRequest,
    response: { status: 200, description: "Updated.", schema: C.AdminUnit },
    errors: [404],
    handler: async ({ params, body }) => {
      const unit = await prisma.sellUnit.findUnique({ where: { id: params.unitId } });
      if (!unit) throw notFound("Unit");
      const { reviewed, aliases, ...fields } = body;
      await prisma.sellUnit.update({
        where: { id: unit.id },
        data: { ...fields, aliases: normalizeAliases(aliases), needsReview: without(unit.needsReview, reviewed) },
      });
      return (await unitPayload({ id: unit.id }))[0]!;
    },
  });

  api.route({
    method: "get",
    path: "/catalog/review",
    tags: ["Catalog"],
    summary: "List catalog text still to be checked",
    description: "Nodes, labels, values and units whose text in some language is flagged for review.",
    access: ["admin"],
    query: C.ReviewQuery,
    response: { status: 200, description: "OK, by kind then key; at most 200.", schema: z.array(C.ReviewItem) },
    handler: async ({ query }) => {
      const flagged = query.language ? { needsReview: { has: query.language } } : { needsReview: { isEmpty: false } };
      const wants = (kind: z.infer<typeof C.ReviewKind>) => !query.kind || query.kind === kind;
      const LIMIT = 200;
      const items: z.input<typeof C.ReviewItem>[] = [];
      const item = (kind: z.infer<typeof C.ReviewKind>, row: { id: string; name: Prisma.JsonValue; needsReview: string[] }, labelId?: string) =>
        ({ kind, id: row.id, ...(labelId && { labelId }), name: text(row.name), needsReview: row.needsReview as Language[] });
      const order = { orderBy: { id: "asc" as const }, take: LIMIT };
      if (wants("node")) items.push(...(await prisma.catalogNode.findMany({ where: flagged, ...order })).map((r) => item("node", r)));
      if (wants("label")) items.push(...(await prisma.label.findMany({ where: flagged, ...order })).map((r) => item("label", r)));
      if (wants("value")) {
        const values = await prisma.labelValue.findMany({ where: flagged, orderBy: [{ labelId: "asc" }, { key: "asc" }], take: LIMIT });
        items.push(...values.map((v) => item("value", { ...v, id: v.key }, v.labelId)));
      }
      if (wants("unit")) items.push(...(await prisma.sellUnit.findMany({ where: flagged, ...order })).map((r) => item("unit", r)));
      return items.slice(0, LIMIT);
    },
  });
}

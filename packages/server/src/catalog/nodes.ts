// The catalog tree as buyers and admins see it: paths, children with product counts, icons.
// The whole tree is read in one query; it is a few thousand small rows at most.
import { prisma, type CatalogNode, type City, type Prisma } from "@stroybazaar/db";
import { parseIcon } from "@stroybazaar/shared";
import { loadCatalogSettings } from "./settings";

/** Products buyers can see: switched on, from a supplier that isn't suspended, optionally serving a city. */
export function listedProductWhere(city?: City): Prisma.ProductWhereInput {
  return { active: true, supplier: { status: { not: "suspended" }, ...(city && { cities: { has: city } }) } };
}

export type CatalogTree = {
  byId: Map<string, CatalogNode>;
  /** Children by parent id (null for categories), in sort order. */
  children: Map<string | null, CatalogNode[]>;
};

export async function loadTree(): Promise<CatalogTree> {
  const nodes = await prisma.catalogNode.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const children = new Map<string | null, CatalogNode[]>();
  for (const node of nodes) children.set(node.parentId, [...(children.get(node.parentId) ?? []), node]);
  return { byId: new Map(nodes.map((n) => [n.id, n])), children };
}

/** Buyers see a node when neither it nor any ancestor is hidden. */
export function isVisible(tree: CatalogTree, node: CatalogNode): boolean {
  return !node.hidden && node.ancestorIds.every((id) => !tree.byId.get(id)?.hidden);
}

/** Root first, without pass-through levels, ending with the node itself. */
export function pathOf(tree: CatalogTree, node: CatalogNode): CatalogNode[] {
  const ancestors = node.ancestorIds.map((id) => tree.byId.get(id)).filter((n): n is CatalogNode => !!n && !n.passThrough);
  return [...ancestors, node];
}

export async function getNodeWithPath(
  id: string,
  tree?: CatalogTree,
): Promise<{ node: CatalogNode; path: CatalogNode[]; hidden: boolean } | null> {
  const t = tree ?? (await loadTree());
  const node = t.byId.get(id);
  if (!node) return null;
  return { node, path: pathOf(t, node), hidden: !isVisible(t, node) };
}

/** A node's icon, or else its nearest ancestor's; a shortcut without its own uses its target's. Unknown icons are skipped. */
export function resolveIcon(tree: CatalogTree, node: CatalogNode): string | null {
  const target = (node.linkToId && tree.byId.get(node.linkToId)) || node;
  const chain = [node, target, ...[...target.ancestorIds].reverse().map((id) => tree.byId.get(id))];
  return chain.find((n) => n && parseIcon(n.icon))?.icon ?? null;
}

const shortcutsOf = (tree: CatalogTree, includeHidden: boolean) =>
  [...tree.byId.values()].filter((n) => n.linkToId && (includeHidden || isVisible(tree, n)));

/** The nodes a product in this subgroup can be reached from: its ancestors, and shortcuts to any of them (and theirs). */
function reachOf(subgroup: CatalogNode, shortcuts: CatalogNode[]): Set<string> {
  const reach = new Set([subgroup.id, ...subgroup.ancestorIds]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of shortcuts) {
      if (!reach.has(s.id) && reach.has(s.linkToId!)) {
        for (const id of [s.id, ...s.ancestorIds]) reach.add(id);
        changed = true;
      }
    }
  }
  return reach;
}

/**
 * Listed products per node: each product counts once at its subgroup and every node it can be reached
 * from, shortcuts included. Subgroups under a hidden node don't count unless `includeHidden`.
 */
export async function listedCounts(city?: City, opts: { includeHidden?: boolean; tree?: CatalogTree } = {}): Promise<Map<string, number>> {
  const tree = opts.tree ?? (await loadTree());
  const groups = await prisma.product.groupBy({
    by: ["subgroupId"],
    where: { ...listedProductWhere(city), subgroupId: { not: null } },
    _count: { _all: true },
  });
  const shortcuts = shortcutsOf(tree, !!opts.includeHidden);
  const counts = new Map<string, number>();
  for (const group of groups) {
    const subgroup = tree.byId.get(group.subgroupId!);
    if (!subgroup || (!opts.includeHidden && !isVisible(tree, subgroup))) continue;
    for (const id of reachOf(subgroup, shortcuts)) counts.set(id, (counts.get(id) ?? 0) + group._count._all);
  }
  return counts;
}

export type NodeCard = { node: CatalogNode; count: number; icon: string | null };

/**
 * A node's children with counts and icons. A pass-through child is replaced by its own children; one
 * without children (a subgroup) is shown as itself beside siblings, and left out when it is the only
 * child, so its parent lists the products itself. Buyers never get hidden ones, and get empty ones (count 0) only while the admin switch
 * `showEmptyBranches` is on (`showEmpty`, read from the settings when not given); admins get everything.
 */
export async function childrenOf(
  parentId: string | null,
  opts: { buyer: boolean; city?: City; tree?: CatalogTree; counts?: Map<string, number>; showEmpty?: boolean },
): Promise<NodeCard[]> {
  const tree = opts.tree ?? (await loadTree());
  const counts = opts.counts ?? (await listedCounts(opts.city, { includeHidden: !opts.buyer, tree }));
  const showEmpty = !opts.buyer || (opts.showEmpty ?? (await loadCatalogSettings()).showEmptyBranches);
  const kids = (id: string | null) => (tree.children.get(id) ?? []).filter((child) => !opts.buyer || !child.hidden);
  const expand = (id: string | null): CatalogNode[] => {
    const list = kids(id);
    return list.flatMap((child) => {
      if (!child.passThrough) return [child];
      if (kids(child.id).length) return expand(child.id);
      return list.length > 1 ? [child] : [];
    });
  };
  return expand(parentId)
    .map((node) => ({ node, count: counts.get(node.id) ?? 0, icon: resolveIcon(tree, node) }))
    .filter((card) => showEmpty || card.count > 0);
}

/** Nodes in the order a walk of the tree meets them. */
export function treeOrder(tree: CatalogTree): (a: CatalogNode, b: CatalogNode) => number {
  const key = (n: CatalogNode) => [...n.ancestorIds.map((id) => tree.byId.get(id)?.sortOrder ?? 0), n.sortOrder];
  return (a, b) => {
    const [ka, kb] = [key(a), key(b)];
    for (let i = 0; i < Math.min(ka.length, kb.length); i++) if (ka[i] !== kb[i]) return ka[i]! - kb[i]!;
    return ka.length - kb.length || a.id.localeCompare(b.id);
  };
}

/** The subgroups whose products a node lists: the node itself or the subgroups under it, and under shortcuts inside it. */
export async function subgroupIdsUnder(nodeId: string, opts: { visibleOnly?: boolean; tree?: CatalogTree } = {}): Promise<string[]> {
  const tree = opts.tree ?? (await loadTree());
  const start = tree.byId.get(nodeId);
  if (!start) return [];
  const visible = (n: CatalogNode) => !opts.visibleOnly || isVisible(tree, n);
  const nodes = [...tree.byId.values()];
  const roots = new Set<string>();
  const add = (id: string) => {
    const node = tree.byId.get(id);
    if (!node || roots.has(id) || !visible(node)) return;
    roots.add(id);
    for (const s of nodes) if (s.linkToId && (s.id === id || s.ancestorIds.includes(id)) && visible(s)) add(s.linkToId);
  };
  add(start.linkToId ?? start.id);
  return nodes
    .filter((n) => n.level === "subgroup" && !n.linkToId && visible(n) && (roots.has(n.id) || n.ancestorIds.some((a) => roots.has(a))))
    .map((n) => n.id);
}

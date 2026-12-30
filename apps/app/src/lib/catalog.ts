import type { Api } from "@stroybazaar/api-client";

import type { CatalogQuery } from "@stroybazaar/shared";

/** A link to a catalog node, or to the main catalog when there is none, keeping only what is set. */
export function catalogHref(nodeId: string | undefined, query: CatalogQuery = {}) {
  const params = new URLSearchParams();
  if (query.filters) params.set("filters", query.filters);
  if (query.priceMin !== undefined) params.set("priceMin", String(query.priceMin));
  if (query.priceMax !== undefined) params.set("priceMax", String(query.priceMax));
  if (query.q) params.set("q", query.q);
  if (query.letter) params.set("letter", query.letter);
  const search = params.toString();
  return `/catalog${nodeId ? `/${encodeURIComponent(nodeId)}` : ""}${search ? `?${search}` : ""}`;
}

type WithIcon = { id: string; icon: Api["CatalogIcon"] };

/** Node id -> icon, from the node cards a page already has. */
export const iconMap = (...lists: WithIcon[][]) => new Map(lists.flat().map((node) => [node.id, node.icon]));

/** A product's icon: that of the deepest node on its catalog path the page knows about. */
export function iconOf(product: Pick<Api["Product"], "subgroupPath">, icons: Map<string, Api["CatalogIcon"]>) {
  for (const node of [...product.subgroupPath].reverse()) {
    const icon = icons.get(node.id);
    if (icon) return icon;
  }
  return undefined;
}

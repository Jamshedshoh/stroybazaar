import { prisma } from "@stroybazaar/db";
import {
  catalogFacets,
  catalogProductWhere,
  childrenOf,
  cleanFilters,
  getNodeWithPath,
  inPriceRange,
  isVisible,
  listedCounts,
  loadCatalogSettings,
  loadTree,
  notFound,
  priceRange,
  resolveIcon,
  searchSubgroups,
  specsOf,
  subgroupIdsOf,
  suggestProducts,
  treeOrder,
  z,
  type ApiRouter,
} from "@stroybazaar/server";
import { matchesFilters } from "@stroybazaar/shared";
import * as S from "../schemas";
import { serializeNodeCard, serializeNodeRef } from "../serializers";
import { CatalogFilters, CatalogSearch } from "./catalog";

const text = (value: unknown) => value as z.input<typeof S.LocalizedText>;

/**
 * The catalog tree for buyers: hidden branches never show; branches with nothing listed in the
 * buyer's city show with a count of 0 while the admin switch `showEmptyBranches` is on, else not.
 */
export function registerCatalogTreeRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/nodes",
    tags: ["Catalog"],
    summary: "List the catalog's categories",
    access: "public",
    query: S.CityQuery,
    response: { status: 200, description: "OK, in sort order.", schema: z.array(S.CatalogNodeCard) },
    handler: async ({ query }) => (await childrenOf(null, { buyer: true, city: query.city })).map(serializeNodeCard),
  });

  api.route({
    method: "get",
    path: "/catalog/nodes/{nodeId}",
    tags: ["Catalog"],
    summary: "Get a catalog node with its path and children",
    description: "A shortcut answers with the node it points at.",
    access: "public",
    params: S.CatalogNodeParams,
    query: S.CityQuery,
    response: { status: 200, description: "OK.", schema: S.CatalogNodePage },
    errors: [404],
    handler: async ({ params, query }) => {
      const tree = await loadTree();
      const asked = tree.byId.get(params.nodeId);
      const found = asked && (await getNodeWithPath(asked.linkToId ?? asked.id, tree));
      if (!found || found.hidden) throw notFound("Catalog node");
      const counts = await listedCounts(query.city, { tree });
      const children = await childrenOf(found.node.id, { buyer: true, city: query.city, tree, counts });
      return {
        node: serializeNodeCard({ node: found.node, count: counts.get(found.node.id) ?? 0, icon: resolveIcon(tree, found.node) }),
        path: found.path.map(serializeNodeRef),
        children: children.map(serializeNodeCard),
      };
    },
  });

  api.route({
    method: "get",
    path: "/catalog/home",
    tags: ["Catalog"],
    summary: "List the catalog nodes chosen for the home screen",
    access: "public",
    query: S.CityQuery,
    response: {
      status: 200,
      description: "OK, in catalog order; while the empty-branches switch is off, nodes with nothing listed are left out.",
      schema: z.array(S.CatalogNodeCard),
    },
    handler: async ({ query }) => {
      const [tree, settings] = await Promise.all([loadTree(), loadCatalogSettings()]);
      const counts = await listedCounts(query.city, { tree });
      return [...tree.byId.values()]
        .filter((node) => node.showOnHome && isVisible(tree, node) && (settings.showEmptyBranches || (counts.get(node.id) ?? 0) > 0))
        .sort(treeOrder(tree))
        .map((node) => serializeNodeCard({ node, count: counts.get(node.id) ?? 0, icon: resolveIcon(tree, node) }));
    },
  });

  api.route({
    method: "get",
    path: "/catalog/subgroups",
    tags: ["Catalog"],
    summary: "Find subgroups by their words",
    description:
      "Every word must be found, in any order, language and letter case: in the subgroup's name, its group's or category's, or the name of a kind it offers. Subgroups named by every word come first.",
    access: "public",
    query: z.object({ search: z.string().trim().min(1).max(100) }),
    response: { status: 200, description: "OK, at most 20.", schema: z.array(S.SubgroupMatch) },
    handler: async ({ query }) =>
      (await searchSubgroups(query.search)).map(({ node, path }) => ({
        id: node.id,
        name: text(node.name),
        path: path.map(serializeNodeRef),
        fallback: node.fallback,
      })),
  });

  api.route({
    method: "get",
    path: "/catalog/product-suggestions",
    tags: ["Catalog"],
    summary: "Suggest products while a buyer types",
    description:
      "Every word must fit, in any order and language: in the name, attributes, catalog path or spec values. Small typos are forgiven, except in grades and sizes. Only products of suppliers serving the city.",
    access: "public",
    query: z.object({
      search: z.string().trim().min(1).max(100),
      city: S.City,
      limit: z.coerce.number().int().min(1).max(20).default(8),
    }),
    response: { status: 200, description: "OK, best first.", schema: z.array(S.ProductSuggestion) },
    handler: async ({ query }) =>
      (await suggestProducts(query.search, query)).map((product) => ({
        ...product,
        name: text(product.name),
        unit: text(product.unit),
        category: product.category ? text(product.category) : null,
      })),
  });

  api.route({
    method: "get",
    path: "/catalog/facets",
    tags: ["Catalog"],
    summary: "Get the filters for the products under a node",
    description:
      "Takes the same nodeId, filters, priceMin, priceMax, city and search as `GET /products`. Options are counted within the price range; `price` spans the products the other filters match, whatever their price.",
    access: "public",
    query: z.object({
      nodeId: z.string().optional().openapi({ example: "tiles" }),
      filters: CatalogFilters,
      priceMin: z.coerce.number().min(0).optional(),
      priceMax: z.coerce.number().min(0).optional(),
      city: S.City.optional(),
      search: CatalogSearch,
    }),
    response: { status: 200, description: "OK.", schema: S.CatalogFacets },
    handler: async ({ query }) => {
      const { filters, priceMin, priceMax, ...rest } = query;
      const where = await catalogProductWhere(rest);
      if (!where) return { facets: [], more: [], price: null };
      const products = await prisma.product.findMany({ where, select: { subgroupId: true, specs: true, price: true, unitId: true } });
      // The options are counted on what the list shows; the price range is not narrowed by itself.
      const inRange = products.filter((p) => inPriceRange(p.price, priceMin, priceMax));
      const { selection, labels } = await cleanFilters(filters, subgroupIdsOf(inRange));
      const { facets, more } = await catalogFacets(inRange, selection);
      const range = priceRange(products.filter((p) => matchesFilters(specsOf(p.specs), selection, labels)));
      const unit = range && (await prisma.sellUnit.findUnique({ where: { id: range.unitId } }));
      return {
        facets: facets as z.input<typeof S.Facet>[],
        more: more as z.input<typeof S.Facet>[],
        price: range && unit ? { min: range.min, max: range.max, unit: text(unit.name) } : null,
      };
    },
  });
}

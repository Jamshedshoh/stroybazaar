import { prisma } from "@stroybazaar/db";
import { getNodeWithPath, notFound, searchProductTypes, typeLabels, z, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";
import { SupplierHeader, supplierIdOf } from "../supplier";

type Localized = z.input<typeof S.LocalizedText>;
const text = (value: unknown) => value as Localized;
const ref = (node: { id: string; name: unknown }) => ({ id: node.id, name: text(node.name) });

/** What suppliers classify products with: product types, their labels, and selling units. */
export function registerCatalogRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/catalog/types",
    tags: ["Catalog"],
    summary: "Find product types by name",
    description: "Matches any language in any letter case. Hidden types are not offered.",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({ search: z.string().trim().min(1).max(100) }),
    response: { status: 200, description: "OK, at most 20.", schema: z.array(S.ProductTypeMatch) },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      supplierIdOf(user, headers);
      return (await searchProductTypes(query.search)).map(({ node, path }) => ({
        ...ref(node),
        path: path.map(ref),
        fallback: node.fallback,
      }));
    },
  });

  api.route({
    method: "get",
    path: "/catalog/types/{typeId}",
    tags: ["Catalog"],
    summary: "Get a product type with the labels its products are described by",
    access: "authenticated",
    headers: SupplierHeader,
    params: z.object({ typeId: z.string().min(1).openapi({ example: "portland-cement" }) }),
    response: { status: 200, description: "OK.", schema: S.SupplierProductType },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const supplierId = supplierIdOf(user, headers);
      const found = await getNodeWithPath(params.typeId);
      // A hidden type is still served, so products already of that type can be edited.
      if (!found || found.node.level !== "productType" || found.node.linkToId) throw notFound("Product type");
      const labels = await typeLabels(found.node.id, { supplierId });
      return {
        ...ref(found.node),
        path: found.path.map(ref),
        fallback: found.node.fallback,
        labels: labels.map(({ label, values, typeLabel }) => ({
          ...typeLabel,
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

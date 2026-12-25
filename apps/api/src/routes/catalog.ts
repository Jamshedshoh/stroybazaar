import { prisma } from "@stroybazaar/db";
import {
  catalogFieldsForCreate,
  catalogFieldsForUpdate,
  catalogProductWhere,
  cleanFilters,
  forbidden,
  listedProductWhere,
  missingFor,
  nextActive,
  notFound,
  specsOf,
  z,
  type ApiRouter,
  type AuthUser,
} from "@stroybazaar/server";
import { matchesFilters } from "@stroybazaar/shared";
import * as S from "../schemas";
import { isStaffOf, requireStaff, requireSupplierId } from "../supplier";
import { forDisplay, forDisplayOne, productInclude, serializeCategory, serializeProduct } from "../serializers";

export const CatalogSearch = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .optional()
  .openapi({ description: "Case-insensitive search across names, attributes, product type names and spec value names." });

export const CatalogFilters = z
  .string()
  .max(2000)
  .optional()
  .openapi({
    description:
      "Spec filters: `label:value1,value2` (any of), `label:min..max` (either end may be left out) or `label:true`, joined by `;`. Unknown labels and values are ignored.",
    example: "finish:matte;thickness:8..12",
  });

const ProductsQuery = z.object({
  nodeId: z.string().optional().openapi({ description: "Only products under this catalog node.", example: "cement" }),
  filters: CatalogFilters,
  priceMin: z.coerce.number().min(0).optional(),
  priceMax: z.coerce.number().min(0).optional(),
  categoryId: z.string().optional().openapi({ example: "cement", description: "Deprecated: use nodeId." }),
  supplierId: z.string().optional().openapi({ example: "sup-1" }),
  city: S.City.optional().openapi({ description: "Only products of suppliers serving this city." }),
  search: CatalogSearch,
});

async function ownedProduct(user: AuthUser, productId: string) {
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) throw notFound("Product");
  if (user.role === "admin") return product;
  requireStaff(user);
  if (!isStaffOf(user, product.supplierId)) throw forbidden("You can only change your own products.");
  return product;
}

export function registerCatalogRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/categories",
    tags: ["Catalog"],
    summary: "List translated product categories",
    access: "public",
    response: { status: 200, description: "OK.", schema: z.array(S.Category) },
    handler: async () => {
      const categories = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
      return categories.map(serializeCategory);
    },
  });

  api.route({
    method: "get",
    path: "/products",
    tags: ["Catalog"],
    summary: "List products, optionally under a catalog node and filtered by specs",
    access: "public",
    query: ProductsQuery,
    headers: S.LanguageHeader,
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.Product) },
    handler: async ({ query }) => {
      const { filters, ...rest } = query;
      const where = await catalogProductWhere(rest);
      if (!where) return [];
      const [products, { selection, labels }] = await Promise.all([
        prisma.product.findMany({ where, include: productInclude, orderBy: { createdAt: "desc" } }),
        cleanFilters(filters),
      ]);
      const matched = products.filter((p) => matchesFilters(specsOf(p.specs), selection, labels));
      return (await forDisplay(matched)).map(serializeProduct);
    },
  });

  api.route({
    method: "get",
    path: "/products/{productId}",
    tags: ["Catalog"],
    summary: "Get one product",
    access: "public",
    params: S.ProductParams,
    response: { status: 200, description: "OK.", schema: S.Product },
    errors: [404],
    handler: async ({ params }) => {
      const product = await prisma.product.findFirst({
        where: { ...listedProductWhere(), id: params.productId },
        include: productInclude,
      });
      if (!product) throw notFound("Product");
      return serializeProduct(await forDisplayOne(product));
    },
  });

  api.route({
    method: "get",
    path: "/me/products",
    tags: ["Catalog"],
    summary: "List the current supplier's products (supplier dashboard)",
    description: "Includes hidden products, unlike `GET /products`.",
    access: "authenticated",
    query: S.ActingSupplierQuery,
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.SupplierProduct) },
    errors: [403, 422],
    handler: async ({ user, query }) => {
      const products = await prisma.product.findMany({
        where: { supplierId: requireSupplierId(user, query.supplierId) },
        include: productInclude,
        orderBy: { createdAt: "desc" },
      });
      return (await forDisplay(products)).map(serializeOwnProduct);
    },
  });

  api.route({
    method: "post",
    path: "/products",
    tags: ["Catalog"],
    summary: "Create a product listing (supplier dashboard)",
    description: "Suppliers list and price their own products (business model section 1).",
    access: "authenticated",
    body: S.ProductInput,
    response: { status: 201, description: "Created; unlisted when required specs are missing.", schema: S.SupplierProduct },
    errors: [403, 422],
    handler: async ({ user, body }) => {
      const { supplierId: chosen, wholesaleTiers, image, active, categoryId: _category, unit: _unit, productTypeId, unitId, specs, suggestions, typeNote, ...data } =
        body;
      const supplierId = requireSupplierId(user, chosen);
      const product = await prisma.$transaction(async (tx) => {
        const { missing: _missing, ...catalog } = await catalogFieldsForCreate({ productTypeId, unitId, specs, suggestions, typeNote }, supplierId, tx);
        return tx.product.create({
          data: {
            ...data,
            ...catalog,
            active: active && !catalog.incomplete,
            imageUrl: image ?? null,
            supplierId,
            wholesaleTiers: { create: wholesaleTiers },
          },
          include: productInclude,
        });
      });
      return serializeOwnProduct(await forDisplayOne(product));
    },
  });

  api.route({
    method: "patch",
    path: "/products/{productId}",
    tags: ["Catalog"],
    summary: "Update a product listing (supplier dashboard)",
    description: "Only the owning supplier or an admin. `wholesaleTiers`, when sent, replaces all tiers.",
    access: "authenticated",
    params: S.ProductParams,
    body: S.UpdateProductInput,
    response: { status: 200, description: "Updated.", schema: S.SupplierProduct },
    errors: [403, 404, 422],
    handler: async ({ user, params, body }) => {
      const stored = await ownedProduct(user, params.productId);
      const { wholesaleTiers, image, active, categoryId: _category, unit: _unit, productTypeId, unitId, specs, suggestions, typeNote, ...data } = body;
      const product = await prisma.$transaction(async (tx) => {
        const catalog = await catalogFieldsForUpdate({ productTypeId, unitId, specs, suggestions, typeNote }, stored, stored.supplierId, tx);
        const { missing, ...fields } = catalog ?? { missing: undefined };
        const nowActive = nextActive(active, stored.active, active && !stored.active ? (missing ?? (await missingFor(stored))) : []);
        return tx.product.update({
          where: { id: params.productId },
          data: {
            ...data,
            ...(catalog && { ...fields, catalogNotice: null }),
            active: nowActive,
            ...(image !== undefined && { imageUrl: image }),
            ...(wholesaleTiers && { wholesaleTiers: { deleteMany: {}, create: wholesaleTiers } }),
          },
          include: productInclude,
        });
      });
      return serializeOwnProduct(await forDisplayOne(product));
    },
  });
}

function serializeOwnProduct(product: Parameters<typeof serializeProduct>[0]) {
  return {
    ...serializeProduct(product),
    active: product.active,
    incomplete: product.incomplete,
    typeNote: product.typeNote,
    catalogNotice: product.catalogNotice,
  };
}

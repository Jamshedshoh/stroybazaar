import { prisma } from "@stroybazaar/db";
import { findUsableMedia } from "@stroybazaar/media-store";
import {
  catalogFieldsForCreate,
  catalogFieldsForUpdate,
  missingFor,
  nextActive,
  notFound,
  unprocessable,
  z,
  type ApiRouter,
  assertPricesUnlocked,
  lockSupplierCampaigns,
  type AuthUser,
} from "@stroybazaar/server";
import * as S from "../schemas";
import { productInclude, serializeProduct, withMedia, withMediaOne } from "../serializers";
import { SupplierHeader, type SupplierHeaders, supplierIdOf } from "../supplier";

/** A library image, or an upload of this supplier; anything else is unknown to it. */
async function assertMedia(mediaId: string | null | undefined, supplierId: string) {
  if (!mediaId) return;
  if (!(await findUsableMedia(mediaId, supplierId))) throw unprocessable("UNKNOWN_MEDIA", "Choose an image from the library or your uploads.");
}

/** Another supplier's product is reported as not found, so ids cannot be probed. */
async function ownProduct(user: AuthUser, productId: string, headers: SupplierHeaders) {
  const product = await prisma.product.findFirst({
    where: { id: productId, supplierId: supplierIdOf(user, headers) },
    include: productInclude,
  });
  if (!product) throw notFound("Product");
  return product;
}

export function registerProductRoutes(api: ApiRouter) {
  api.route({
    method: "get",
    path: "/products",
    tags: ["Products"],
    summary: "List your products",
    description: "Includes hidden products. Newest first.",
    access: "authenticated",
    headers: SupplierHeader,
    query: z.object({
      active: z
        .enum(["true", "false"])
        .transform((value) => value === "true")
        .optional()
        .openapi({ description: "Only visible (`true`) or only hidden (`false`) products." }),
    }),
    response: { status: 200, description: "OK.", schema: z.array(S.Product) },
    errors: [403, 409],
    handler: async ({ user, headers, query }) => {
      const products = await prisma.product.findMany({
        where: { supplierId: supplierIdOf(user, headers), active: query.active },
        include: productInclude,
        orderBy: { createdAt: "desc" },
      });
      return (await withMedia(products)).map(serializeProduct);
    },
  });

  api.route({
    method: "get",
    path: "/products/{productId}",
    tags: ["Products"],
    summary: "Get one of your products",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.ProductParams,
    response: { status: 200, description: "OK.", schema: S.Product },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) =>
      serializeProduct(await withMediaOne(await ownProduct(user, params.productId, headers))),
  });

  api.route({
    method: "post",
    path: "/products",
    tags: ["Products"],
    summary: "Add a product listing",
    description: "Pending suppliers can list products; only quoting needs verification.",
    access: "authenticated",
    headers: SupplierHeader,
    body: S.CreateProductRequest,
    response: { status: 201, description: "Created.", schema: S.Product },
    errors: [403, 409],
    handler: async ({ user, headers, body }) => {
      const supplierId = supplierIdOf(user, headers);
      await assertMedia(body.mediaId, supplierId);
      const { wholesaleTiers, image, active, subgroupId, unitId, specs, suggestions, classNote, ...data } = body;
      const product = await prisma.$transaction(async (tx) => {
        const { missing: _missing, ...catalog } = await catalogFieldsForCreate({ subgroupId, unitId, specs, suggestions, classNote }, supplierId, tx);
        return tx.product.create({
          data: {
            ...data,
            ...catalog,
            // An incomplete product is saved as a draft.
            active: active && !catalog.incomplete,
            imageUrl: image ?? null,
            supplierId,
            wholesaleTiers: { create: wholesaleTiers },
          },
          include: productInclude,
        });
      });
      return serializeProduct(await withMediaOne(product));
    },
  });

  api.route({
    method: "patch",
    path: "/products/{productId}",
    tags: ["Products"],
    summary: "Update a product listing",
    description: "Send only the fields to change. `wholesaleTiers`, when sent, replaces all tiers.",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.ProductParams,
    body: S.UpdateProductRequest,
    response: { status: 200, description: "Updated.", schema: S.Product },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const product = await ownProduct(user, params.productId, headers);
      await assertMedia(body.mediaId, product.supplierId);
      const { wholesaleTiers, image, active, subgroupId, unitId, specs, suggestions, classNote, ...data } = body;
      const updated = await prisma.$transaction(async (tx) => {
        if (data.price !== undefined || wholesaleTiers) {
          await lockSupplierCampaigns(tx, product.supplierId);
          await assertPricesUnlocked(product, { price: data.price, wholesaleTiers }, tx);
        }
        const catalog = await catalogFieldsForUpdate({ subgroupId, unitId, specs, suggestions, classNote }, product, product.supplierId, tx);
        const { missing, ...fields } = catalog ?? { missing: undefined };
        const nowActive = nextActive(active, product.active, active && !product.active ? (missing ?? (await missingFor(product))) : []);
        return tx.product.update({
          where: { id: product.id },
          data: {
            ...data,
            // Saving specs answers the catalog team's notice.
            ...(catalog && { ...fields, catalogNotice: null }),
            active: nowActive,
            ...(image !== undefined && { imageUrl: image }),
            ...(wholesaleTiers && { wholesaleTiers: { deleteMany: {}, create: wholesaleTiers } }),
          },
          include: productInclude,
        });
      });
      return serializeProduct(await withMediaOne(updated));
    },
  });
}

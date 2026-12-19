import { prisma } from "@stroybazaar/db";
import { notLinked, unprocessable, z, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { MAX_IMAGE_BYTES, requireImage } from "../images";
import { jsonOrNull, serializeMedia, storeFile, textOf } from "../media";
import * as S from "../schemas";
import type { MediaStorage } from "../storage";

/** The library is for the people who list products: supplier staff and moderators. */
function requireStaffOrModerator(user: AuthUser) {
  if (user.role !== "admin" && user.supplierIds.length === 0) throw notLinked();
}

async function searchIds(search: string) {
  const pattern = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "MediaAsset"
    WHERE kind = 'library' AND (
      caption->>'en' ILIKE ${pattern} OR caption->>'ru' ILIKE ${pattern} OR caption->>'tj' ILIKE ${pattern}
      OR description->>'en' ILIKE ${pattern} OR description->>'ru' ILIKE ${pattern} OR description->>'tj' ILIKE ${pattern})`;
  return rows.map((row) => row.id);
}

export async function assertCategory(categoryId: string | null | undefined) {
  if (!categoryId) return;
  if (!(await prisma.category.findUnique({ where: { id: categoryId } }))) {
    throw unprocessable("UNKNOWN_CATEGORY", `Category "${categoryId}" does not exist.`);
  }
}

export function registerLibraryRoutes(api: ApiRouter, storage: MediaStorage) {
  api.route({
    method: "get",
    path: "/library",
    tags: ["Library"],
    summary: "Browse the image library",
    description: "Images moderators keep for every supplier to use on their products. Newest first.",
    access: "authenticated",
    query: S.Paging.extend({
      categoryId: z.string().optional().openapi({ example: "cement" }),
      search: z.string().trim().min(1).max(100).optional().openapi({ description: "Searches captions and descriptions in every language." }),
    }),
    response: { status: 200, description: "OK.", schema: S.MediaPage },
    errors: [403],
    handler: async ({ user, query }) => {
      requireStaffOrModerator(user);
      const ids = query.search ? await searchIds(query.search) : undefined;
      const where = { kind: "library" as const, categoryId: query.categoryId, id: ids && { in: ids } };
      const [items, total] = await Promise.all([
        prisma.mediaAsset.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.mediaAsset.count({ where }),
      ]);
      return { items: items.map(serializeMedia), total, page: query.page, pageSize: query.pageSize };
    },
  });

  api.route({
    method: "post",
    path: "/library",
    tags: ["Library"],
    summary: "Add an image to the library",
    description: "JPEG, PNG or WebP. Moderators' text needs no moderation. Edit captions per language with `PATCH /media/{mediaId}`.",
    access: ["admin"],
    upload: { field: "file", maxBytes: MAX_IMAGE_BYTES },
    body: S.LibraryFields,
    response: { status: 201, description: "Added.", schema: S.Media },
    handler: async ({ user, body, file }) => {
      const image = requireImage(file);
      await assertCategory(body.categoryId);
      const storageKey = await storeFile(storage, "library", image);
      const asset = await prisma.mediaAsset.create({
        data: {
          kind: "library",
          storageKey,
          mimeType: image.mimeType,
          byteSize: image.data.length,
          categoryId: body.categoryId,
          uploadedById: user.id,
          caption: jsonOrNull(textOf(body.caption)),
          description: jsonOrNull(textOf(body.description)),
          textStatus: "approved",
        },
      });
      return serializeMedia(asset);
    },
  });
}

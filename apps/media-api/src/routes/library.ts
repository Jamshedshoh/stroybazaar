import { prisma } from "@stroybazaar/db";
import { mediaStore, type MediaDoc } from "@stroybazaar/media-store";
import { notLinked, unprocessable, z, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import type { Filter } from "mongodb";
import { MAX_IMAGE_BYTES, requireImage } from "../images";
import { createMedia, serializeMedia, textOf } from "../media";
import * as S from "../schemas";

/** The library is for the people who list products: supplier staff and moderators. */
function requireStaffOrModerator(user: AuthUser) {
  if (user.role !== "admin" && user.supplierIds.length === 0) throw notLinked();
}

/** Matches captions and descriptions in every language, case-insensitively. */
function searchFilter(search: string): Filter<MediaDoc> {
  const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  return { $or: ["caption", "description"].flatMap((field) => ["en", "ru", "tj"].map((lang) => ({ [`${field}.${lang}`]: pattern }))) };
}

/** A catalog node at any level; the retiring flat categories still count until they are removed. */
export async function assertCategory(categoryId: string | null | undefined) {
  if (!categoryId) return;
  const found =
    (await prisma.catalogNode.findUnique({ where: { id: categoryId } })) ?? (await prisma.category.findUnique({ where: { id: categoryId } }));
  if (!found) {
    throw unprocessable("UNKNOWN_CATEGORY", `Category "${categoryId}" does not exist.`);
  }
}

export function registerLibraryRoutes(api: ApiRouter) {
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
      const filter: Filter<MediaDoc> = {
        kind: "library",
        ...(query.categoryId && { categoryId: query.categoryId }),
        ...(query.search && searchFilter(query.search)),
      };
      const { media } = await mediaStore();
      const [items, total] = await Promise.all([
        media
          .find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((query.page - 1) * query.pageSize)
          .limit(query.pageSize)
          .toArray(),
        media.countDocuments(filter),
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
      const doc = await createMedia(image, {
        kind: "library",
        supplierId: null,
        categoryId: body.categoryId ?? null,
        uploadedById: user.id,
        caption: textOf(body.caption),
        description: textOf(body.description),
        textStatus: "approved",
      });
      return serializeMedia(doc);
    },
  });
}

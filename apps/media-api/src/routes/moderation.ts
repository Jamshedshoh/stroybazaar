import { prisma } from "@stroybazaar/db";
import { unprocessable, type ApiRouter } from "@stroybazaar/server";
import { deleteMedia, findMedia, jsonOrNull, serializeMedia } from "../media";
import * as S from "../schemas";
import type { MediaStorage } from "../storage";
import { assertCategory } from "./library";

export function registerModerationRoutes(api: ApiRouter, storage: MediaStorage) {
  api.route({
    method: "get",
    path: "/moderation",
    tags: ["Moderation"],
    summary: "Supplier uploads by caption status",
    description: "The moderation queue: `status=pending` (the default) lists text waiting for a decision, oldest first.",
    access: ["admin"],
    query: S.Paging.extend({ status: S.MediaTextStatus.default("pending") }),
    response: { status: 200, description: "OK.", schema: S.ModerationPage },
    handler: async ({ query }) => {
      const where = { kind: "upload" as const, textStatus: query.status };
      const [items, total] = await Promise.all([
        prisma.mediaAsset.findMany({
          where,
          include: { supplier: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
        }),
        prisma.mediaAsset.count({ where }),
      ]);
      return {
        items: items.map((item) => ({ ...serializeMedia(item), supplierName: item.supplier?.name ?? null })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    },
  });

  api.route({
    method: "patch",
    path: "/media/{mediaId}",
    tags: ["Moderation"],
    summary: "Moderate or edit an image's text",
    description:
      "Approve or reject a caption and description, or rewrite them per language. A moderator's edit is approved unless `textStatus` says otherwise.",
    access: ["admin"],
    params: S.MediaParams,
    body: S.UpdateMediaRequest,
    response: { status: 200, description: "Updated.", schema: S.Media },
    errors: [404],
    handler: async ({ user, params, body }) => {
      const asset = await findMedia(params.mediaId);
      if (body.categoryId !== undefined && asset.kind !== "library") {
        throw unprocessable("NOT_LIBRARY_IMAGE", "Only library images have a category.");
      }
      await assertCategory(body.categoryId);
      const textChanged = body.caption !== undefined || body.description !== undefined;
      const updated = await prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          ...(body.caption !== undefined && { caption: jsonOrNull(body.caption) }),
          ...(body.description !== undefined && { description: jsonOrNull(body.description) }),
          ...(body.categoryId !== undefined && { categoryId: body.categoryId }),
          ...((body.textStatus || textChanged) && {
            textStatus: body.textStatus ?? "approved",
            moderatedById: user.id,
            moderatedAt: new Date(),
          }),
        },
      });
      return serializeMedia(updated);
    },
  });

  api.route({
    method: "delete",
    path: "/media/{mediaId}",
    tags: ["Moderation"],
    summary: "Delete any image",
    description: "Removes a library image or a supplier's upload. Products showing it go back to their image link, or no image.",
    access: ["admin"],
    params: S.MediaParams,
    response: { status: 204, description: "Deleted." },
    errors: [404],
    handler: async ({ params }) => {
      await deleteMedia(storage, await findMedia(params.mediaId));
    },
  });
}

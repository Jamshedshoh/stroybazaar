import { prisma } from "@stroybazaar/db";
import { mediaStore, type MediaDoc } from "@stroybazaar/media-store";
import { unprocessable, type ApiRouter } from "@stroybazaar/server";
import type { Filter } from "mongodb";
import { deleteMedia, findMedia, serializeMedia, updateMedia } from "../media";
import * as S from "../schemas";
import { assertCategory } from "./library";

export function registerModerationRoutes(api: ApiRouter) {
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
      const filter: Filter<MediaDoc> = { kind: "upload", textStatus: query.status };
      const { media } = await mediaStore();
      const [items, total] = await Promise.all([
        media
          .find(filter)
          .sort({ createdAt: 1, _id: 1 })
          .skip((query.page - 1) * query.pageSize)
          .limit(query.pageSize)
          .toArray(),
        media.countDocuments(filter),
      ]);
      // Suppliers live in Postgres.
      const supplierIds = [...new Set(items.map((item) => item.supplierId).filter((id) => id !== null))];
      const suppliers = await prisma.supplier.findMany({ where: { id: { in: supplierIds } }, select: { id: true, name: true } });
      const names = new Map(suppliers.map((s) => [s.id, s.name]));
      return {
        items: items.map((item) => ({ ...serializeMedia(item), supplierName: (item.supplierId && names.get(item.supplierId)) ?? null })),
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
      const doc = await findMedia(params.mediaId);
      if (body.categoryId !== undefined && doc.kind !== "library") {
        throw unprocessable("NOT_LIBRARY_IMAGE", "Only library images have a category.");
      }
      await assertCategory(body.categoryId);
      const textChanged = body.caption !== undefined || body.description !== undefined;
      const updated = await updateMedia(doc, {
        ...(body.caption !== undefined && { caption: body.caption }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.categoryId !== undefined && { categoryId: body.categoryId }),
        ...((body.textStatus || textChanged) && {
          textStatus: body.textStatus ?? "approved",
          moderatedById: user.id,
          moderatedAt: new Date(),
        }),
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
      await deleteMedia(await findMedia(params.mediaId));
    },
  });
}

import { prisma } from "@stroybazaar/db";
import { SupplierHeader, supplierIdOf, z, type ApiRouter } from "@stroybazaar/server";
import { MAX_IMAGE_BYTES, requireImage } from "../images";
import { deleteMedia, findMedia, jsonOrNull, serializeMedia, storeFile, textOf } from "../media";
import * as S from "../schemas";
import type { MediaStorage } from "../storage";

/** Text a supplier wrote waits for a moderator; no text has nothing to moderate. */
const statusFor = (caption: unknown, description: unknown) => (caption || description ? "pending" : "approved");

export function registerUploadRoutes(api: ApiRouter, storage: MediaStorage) {
  api.route({
    method: "get",
    path: "/uploads",
    tags: ["Uploads"],
    summary: "Your supplier's uploaded images",
    access: "authenticated",
    headers: SupplierHeader,
    response: { status: 200, description: "OK, newest first.", schema: z.array(S.Media) },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const uploads = await prisma.mediaAsset.findMany({
        where: { kind: "upload", supplierId: supplierIdOf(user, headers) },
        orderBy: { createdAt: "desc" },
      });
      return uploads.map(serializeMedia);
    },
  });

  api.route({
    method: "post",
    path: "/uploads",
    tags: ["Uploads"],
    summary: "Upload an image",
    description:
      "JPEG, PNG or WebP, at most 5 MB. Usable on your products straight away; a caption or description is shown to buyers once a moderator approves it.",
    access: "authenticated",
    headers: SupplierHeader,
    upload: { field: "file", maxBytes: MAX_IMAGE_BYTES },
    body: S.UploadFields,
    response: { status: 201, description: "Uploaded.", schema: S.Media },
    errors: [403, 409],
    handler: async ({ user, headers, body, file }) => {
      const supplierId = supplierIdOf(user, headers);
      const image = requireImage(file);
      const storageKey = await storeFile(storage, "upload", image);
      const asset = await prisma.mediaAsset.create({
        data: {
          kind: "upload",
          supplierId,
          storageKey,
          mimeType: image.mimeType,
          byteSize: image.data.length,
          uploadedById: user.id,
          caption: jsonOrNull(textOf(body.caption)),
          description: jsonOrNull(textOf(body.description)),
          textStatus: statusFor(body.caption, body.description),
        },
      });
      return serializeMedia(asset);
    },
  });

  api.route({
    method: "patch",
    path: "/uploads/{mediaId}",
    tags: ["Uploads"],
    summary: "Change an upload's caption or description",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.MediaParams,
    body: S.UpdateUploadRequest,
    response: { status: 200, description: "Updated.", schema: S.Media },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params, body }) => {
      const asset = await findMedia(params.mediaId, { kind: "upload", supplierId: supplierIdOf(user, headers) });
      const caption = body.caption === undefined ? asset.caption : textOf(body.caption);
      const description = body.description === undefined ? asset.description : textOf(body.description);
      const updated = await prisma.mediaAsset.update({
        where: { id: asset.id },
        data: {
          caption: jsonOrNull(caption as ReturnType<typeof textOf>),
          description: jsonOrNull(description as ReturnType<typeof textOf>),
          textStatus: statusFor(caption, description),
          moderatedById: null,
          moderatedAt: null,
        },
      });
      return serializeMedia(updated);
    },
  });

  api.route({
    method: "delete",
    path: "/uploads/{mediaId}",
    tags: ["Uploads"],
    summary: "Delete an upload",
    description: "Products showing it go back to their image link, or no image.",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.MediaParams,
    response: { status: 204, description: "Deleted." },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const asset = await findMedia(params.mediaId, { kind: "upload", supplierId: supplierIdOf(user, headers) });
      await deleteMedia(storage, asset);
    },
  });
}

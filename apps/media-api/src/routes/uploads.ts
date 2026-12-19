import { mediaStore } from "@stroybazaar/media-store";
import { SupplierHeader, supplierIdOf, z, type ApiRouter } from "@stroybazaar/server";
import { MAX_IMAGE_BYTES, requireImage } from "../images";
import { createMedia, deleteMedia, findMedia, serializeMedia, textOf, updateMedia } from "../media";
import * as S from "../schemas";

/** Text a supplier wrote waits for a moderator; no text has nothing to moderate. */
const statusFor = (caption: unknown, description: unknown) => (caption || description ? "pending" : "approved");

export function registerUploadRoutes(api: ApiRouter) {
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
      const { media } = await mediaStore();
      const uploads = await media
        .find({ kind: "upload", supplierId: supplierIdOf(user, headers) })
        .sort({ createdAt: -1, _id: -1 })
        .toArray();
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
      const doc = await createMedia(image, {
        kind: "upload",
        supplierId,
        categoryId: null,
        uploadedById: user.id,
        caption: textOf(body.caption),
        description: textOf(body.description),
        textStatus: statusFor(body.caption, body.description),
      });
      return serializeMedia(doc);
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
      const doc = await findMedia(params.mediaId, { kind: "upload", supplierId: supplierIdOf(user, headers) });
      const caption = body.caption === undefined ? doc.caption : textOf(body.caption);
      const description = body.description === undefined ? doc.description : textOf(body.description);
      const updated = await updateMedia(doc, {
        caption,
        description,
        textStatus: statusFor(caption, description),
        moderatedById: null,
        moderatedAt: null,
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
      await deleteMedia(await findMedia(params.mediaId, { kind: "upload", supplierId: supplierIdOf(user, headers) }));
    },
  });
}

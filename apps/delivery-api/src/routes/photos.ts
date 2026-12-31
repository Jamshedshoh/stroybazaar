import { stroyporter } from "@stroybazaar/delivery-db";
import { ApiError, notFound, unprocessable, type ApiRouter } from "@stroybazaar/server";
import * as S from "../schemas";

/** The site shrinks photos to at most 2000 px before sending them. */
const MAX_BYTES = 3.5 * 1024 * 1024;
const MAX_PER_DAY = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The format by the file's first bytes; its name and claimed type are ignored. */
function imageType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export function registerPhotoRoutes(api: ApiRouter) {
  const common = { tags: ["Driver"], access: "authenticated" as const };

  api.route({
    ...common,
    method: "post",
    path: "/photos",
    summary: "Add a photo of your licence or vehicle",
    description: `JPEG, PNG or WebP, at most 3.5 MB; ${MAX_PER_DAY} a day. Only you and StroyBazaar's admins can open it.`,
    upload: { field: "file", maxBytes: MAX_BYTES },
    response: { status: 201, description: "Added.", schema: S.PhotoRef },
    errors: [429],
    handler: async ({ user, file }) => {
      if (!file) throw unprocessable("FILE_REQUIRED", "Attach the photo as the `file` form field.");
      const mime = imageType(file.buffer);
      if (!mime) throw unprocessable("UNSUPPORTED_IMAGE", "Only JPEG, PNG and WebP images are accepted.");
      const today = await stroyporter.driverPhoto.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
      if (today >= MAX_PER_DAY) throw new ApiError(429, "TOO_MANY_PHOTOS", "That is enough photos for today.");
      return stroyporter.driverPhoto.create({ data: { userId: user.id, mime, bytes: new Uint8Array(file.buffer) }, select: { id: true } });
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/photos/{photoId}",
    summary: "A driver's photo, for them and admins",
    description: "The image itself.",
    params: S.PhotoParams,
    response: { status: 200, description: "The image." },
    errors: [404],
    handler: async ({ res, user, params }) => {
      const photo = await stroyporter.driverPhoto.findFirst({ where: { id: params.photoId, ...(user.role !== "admin" && { userId: user.id }) } });
      if (!photo) throw notFound("Photo");
      res.set({ "Content-Type": photo.mime, "Content-Length": String(photo.bytes.length), "Cache-Control": "private, no-store" });
      res.write(photo.bytes);
    },
  });
}

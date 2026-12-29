import { prisma } from "@stroybazaar/db";
import { ApiError, notFound, SupplierHeader, unprocessable, type ApiRouter } from "@stroybazaar/server";
import { dayStart } from "../limits";
import * as S from "../schemas";
import { ownerOf } from "./conversations";

/** The apps shrink photos to at most 2000 px before sending them. */
const MAX_BYTES = 3.5 * 1024 * 1024;
const MAX_PER_DAY = 100;

/** The format by the file's first bytes; its name and claimed type are ignored. */
function imageType(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export function registerFileRoutes(api: ApiRouter) {
  const common = { tags: ["Photos"], access: "authenticated" as const, headers: SupplierHeader };

  api.route({
    ...common,
    method: "post",
    path: "/files",
    summary: "Add a photo for the next message",
    description: `JPEG, PNG or WebP, at most 3.5 MB; ${MAX_PER_DAY} a day. Send its id with the message. A photo never sent is deleted after a day.`,
    upload: { field: "file", maxBytes: MAX_BYTES },
    response: { status: 201, description: "Added.", schema: S.FileRef },
    errors: [403, 409, 429],
    handler: async ({ user, headers, file }) => {
      const owner = ownerOf(user, headers);
      if (!file) throw unprocessable("FILE_REQUIRED", "Attach the photo as the `file` form field.");
      const mime = imageType(file.buffer);
      if (!mime) throw unprocessable("UNSUPPORTED_IMAGE", "Only JPEG, PNG and WebP images are accepted.");
      if ((await prisma.assistantFile.count({ where: { ...owner, createdAt: { gte: dayStart() } } })) >= MAX_PER_DAY) {
        throw new ApiError(429, "TOO_MANY_PHOTOS", "That is enough photos for today.");
      }
      return prisma.assistantFile.create({ data: { ...owner, mime, bytes: new Uint8Array(file.buffer) }, select: { id: true } });
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/files/{fileId}",
    summary: "A photo from the person's own chat",
    description: "The image itself.",
    params: S.FileParams,
    response: { status: 200, description: "The image." },
    errors: [403, 404, 409],
    handler: async ({ res, user, headers, params }) => {
      const file = await prisma.assistantFile.findFirst({ where: { id: params.fileId, ...ownerOf(user, headers) } });
      if (!file) throw notFound("Photo");
      res.set({ "Content-Type": file.mime, "Content-Length": String(file.bytes.length), "Cache-Control": "private, max-age=86400" });
      res.write(file.bytes);
    },
  });
}

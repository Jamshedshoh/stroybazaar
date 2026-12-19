import { unprocessable, type UploadedFile } from "@stroybazaar/server";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const FORMATS = [
  { mimeType: "image/png", ext: "png", matches: (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mimeType: "image/jpeg", ext: "jpg", matches: (b: Buffer) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    mimeType: "image/webp",
    ext: "webp",
    matches: (b: Buffer) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
] as const;

/**
 * The image format, read from the file's first bytes. The name and the type the client claims are
 * ignored, so a script or SVG renamed to .png is refused.
 */
export function requireImage(file: UploadedFile | undefined) {
  if (!file) throw unprocessable("FILE_REQUIRED", "Attach the image as the `file` form field.");
  const format = FORMATS.find((f) => f.matches(file.buffer));
  if (!format) throw unprocessable("UNSUPPORTED_IMAGE", "Only JPEG, PNG and WebP images are accepted.");
  return { mimeType: format.mimeType, ext: format.ext, data: file.buffer };
}

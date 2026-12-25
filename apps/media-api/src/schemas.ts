import { z } from "@stroybazaar/server";

const DateTime = z.string().openapi({ format: "date-time", example: "2026-12-19T09:30:00.000Z" });

export const LocalizedText = z
  .object({ en: z.string().max(1000), ru: z.string().max(1000), tj: z.string().max(1000) })
  .openapi("LocalizedText");

export const MediaKind = z.enum(["library", "upload"]).openapi("MediaKind", {
  description: "`library`: kept by moderators, usable by every supplier. `upload`: a supplier's own image.",
});

export const MediaTextStatus = z.enum(["pending", "approved", "rejected"]).openapi("MediaTextStatus", {
  description: "Moderation of the caption and description. Buyers only see approved text; the image itself is always usable.",
});

export const Media = z
  .object({
    id: z.string(),
    kind: MediaKind,
    url: z.string().openapi({ format: "uri", description: "Where the image is served, to anyone." }),
    mimeType: z.enum(["image/png", "image/jpeg", "image/webp"]),
    byteSize: z.number().int(),
    supplierId: z.string().nullable().openapi({ description: "The owning supplier, for uploads." }),
    categoryId: z.string().nullable().openapi({ description: "Suggested catalog node (any level), for library images." }),
    caption: LocalizedText.nullable(),
    description: LocalizedText.nullable(),
    textStatus: MediaTextStatus,
    moderatedAt: DateTime.nullable(),
    createdAt: DateTime,
  })
  .openapi("Media");

export const ModerationItem = Media.extend({ supplierName: z.string().nullable() }).openapi("ModerationItem");

const page = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  });

export const MediaPage = page(Media).openapi("MediaPage");
export const ModerationPage = page(ModerationItem).openapi("ModerationPage");

export const Paging = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(24),
});

export const MediaParams = z.object({ mediaId: z.string().openapi({ param: { name: "mediaId", in: "path" } }) });

const caption = z.string().trim().max(200).openapi({ description: "Up to 200 characters." });
const description = z.string().trim().max(1000).openapi({ description: "Up to 1000 characters." });

/** Text sent with a file: one string, stored for every language as written. Empty means none. */
export const UploadFields = z.object({
  caption: caption.optional(),
  description: description.optional(),
});

export const LibraryFields = UploadFields.extend({
  categoryId: z.string().trim().min(1).optional().openapi({ example: "cement", description: "A catalog node at any level (422 `UNKNOWN_CATEGORY` otherwise)." }),
});

export const UpdateUploadRequest = z
  .object({ caption: caption.nullable().optional(), description: description.nullable().optional() })
  .openapi("UpdateUploadRequest", { description: "Changed text goes back to moderation." });

export const UpdateMediaRequest = z
  .object({
    caption: LocalizedText.nullable().optional(),
    description: LocalizedText.nullable().optional(),
    categoryId: z.string().nullable().optional().openapi({ description: "A catalog node at any level; library images only." }),
    textStatus: z.enum(["approved", "rejected"]).optional().openapi({
      description: "Defaults to `approved` when the moderator changes the text.",
    }),
  })
  .openapi("UpdateMediaRequest");

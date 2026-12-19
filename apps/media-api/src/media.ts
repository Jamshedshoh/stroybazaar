import { randomUUID } from "node:crypto";
import { prisma, Prisma } from "@stroybazaar/db";
import { mediaFileUrl, notFound, z } from "@stroybazaar/server";
import type * as S from "./schemas";
import type { MediaStorage } from "./storage";

type Localized = z.input<typeof S.LocalizedText>;
export type MediaAsset = Prisma.MediaAssetGetPayload<object>;

export function serializeMedia(asset: MediaAsset): z.input<typeof S.Media> {
  return {
    id: asset.id,
    kind: asset.kind,
    url: mediaFileUrl(asset.storageKey),
    mimeType: asset.mimeType as z.input<typeof S.Media>["mimeType"],
    byteSize: asset.byteSize,
    supplierId: asset.supplierId,
    categoryId: asset.categoryId,
    caption: asset.caption as Localized | null,
    description: asset.description as Localized | null,
    textStatus: asset.textStatus,
    moderatedAt: asset.moderatedAt?.toISOString() ?? null,
    createdAt: asset.createdAt.toISOString(),
  };
}

/** One string, as a supplier or moderator typed it, stored for every language; empty means none. */
export function textOf(value: string | null | undefined): Localized | null {
  return value ? { en: value, ru: value, tj: value } : null;
}

/** Json columns take `Prisma.DbNull` rather than `null` to store SQL NULL. */
export const jsonOrNull = (value: Localized | null) => value ?? Prisma.DbNull;

/** Stores the file under a new key and returns the key. */
export async function storeFile(storage: MediaStorage, kind: "library" | "upload", image: { ext: string; data: Buffer }) {
  const key = `${kind}/${randomUUID()}.${image.ext}`;
  await storage.put(key, image.data);
  return key;
}

/** Deletes the record first (unlinking products), then the file. */
export async function deleteMedia(storage: MediaStorage, asset: MediaAsset) {
  await prisma.mediaAsset.delete({ where: { id: asset.id } });
  await storage.remove(asset.storageKey);
}

export async function findMedia(id: string, where: Prisma.MediaAssetWhereInput = {}) {
  const asset = await prisma.mediaAsset.findFirst({ where: { id, ...where } });
  if (!asset) throw notFound("Media");
  return asset;
}

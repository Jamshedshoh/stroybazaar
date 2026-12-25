import { prisma } from "@stroybazaar/db";
import { mediaFileUrl, mediaStore, ObjectId, objectId, type LocalizedText, type MediaDoc } from "@stroybazaar/media-store";
import { notFound, type z } from "@stroybazaar/server";
import type { Filter } from "mongodb";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type * as S from "./schemas";

export function serializeMedia(doc: MediaDoc): z.input<typeof S.Media> {
  return {
    id: doc._id.toHexString(),
    kind: doc.kind,
    url: mediaFileUrl(doc._id),
    mimeType: doc.mimeType,
    byteSize: doc.byteSize,
    supplierId: doc.supplierId,
    categoryId: doc.categoryId,
    caption: doc.caption,
    description: doc.description,
    textStatus: doc.textStatus,
    moderatedAt: doc.moderatedAt?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
  };
}

/** One string, as a supplier or moderator typed it, stored for every language; empty means none. */
export function textOf(value: string | null | undefined): LocalizedText | null {
  return value ? { en: value, ru: value, tj: value } : null;
}

type NewMedia = Omit<MediaDoc, "_id" | "mimeType" | "byteSize" | "moderatedById" | "moderatedAt" | "createdAt" | "updatedAt">;

/**
 * Stores the file in GridFS, then its document under the same id. If the document can't be written
 * the file is removed again, so no file is left without a document.
 */
export async function createMedia(image: { mimeType: MediaDoc["mimeType"]; data: Buffer }, fields: NewMedia) {
  const store = await mediaStore();
  const _id = new ObjectId();
  await pipeline(
    Readable.from([image.data]),
    store.files.openUploadStreamWithId(_id, _id.toHexString(), { metadata: { contentType: image.mimeType } }),
  );
  const now = new Date();
  const doc: MediaDoc = {
    _id,
    ...fields,
    mimeType: image.mimeType,
    byteSize: image.data.length,
    moderatedById: null,
    moderatedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  try {
    await store.media.insertOne(doc);
  } catch (error) {
    await store.files.delete(_id).catch(() => undefined);
    throw error;
  }
  return doc;
}

export async function findMedia(id: string, filter: Filter<MediaDoc> = {}) {
  const _id = objectId(id);
  const doc = _id && (await (await mediaStore()).media.findOne({ ...filter, _id }));
  if (!doc) throw notFound("Media");
  return doc;
}

export async function updateMedia(doc: MediaDoc, set: Partial<Omit<MediaDoc, "_id">>) {
  const updated = await (await mediaStore()).media.findOneAndUpdate(
    { _id: doc._id },
    { $set: { ...set, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw notFound("Media");
  return updated;
}

/** Takes the image off products and catalog icons (in Postgres), then deletes its document and its file. */
export async function deleteMedia(doc: MediaDoc) {
  const id = doc._id.toHexString();
  await prisma.product.updateMany({ where: { mediaId: id }, data: { mediaId: null } });
  // A node without an icon shows its parent's.
  await prisma.catalogNode.updateMany({ where: { icon: `media:${id}` }, data: { icon: null } });
  const store = await mediaStore();
  await store.media.deleteOne({ _id: doc._id });
  await store.files.delete(doc._id).catch(() => undefined);
}

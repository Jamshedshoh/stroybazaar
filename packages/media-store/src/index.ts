import { GridFSBucket, MongoClient, ObjectId, type Collection, type Db, type Filter } from "mongodb";

/**
 * Product images live in MongoDB: the file bytes in the `images` GridFS bucket, and each image's
 * caption, description, owner and moderation state in the `media` collection. A media document and
 * its file share one ObjectId. Postgres only keeps `Product.mediaId`, that id as a string.
 */

export type LocalizedText = { en: string; ru: string; tj: string };
export type MediaKind = "library" | "upload";
export type MediaTextStatus = "pending" | "approved" | "rejected";
export type ImageMimeType = "image/png" | "image/jpeg" | "image/webp";

export interface MediaDoc {
  _id: ObjectId;
  kind: MediaKind;
  /** The owning supplier (Postgres id), for uploads. */
  supplierId: string | null;
  /** Suggested category (Postgres id), for library images. */
  categoryId: string | null;
  uploadedById: string;
  mimeType: ImageMimeType;
  byteSize: number;
  caption: LocalizedText | null;
  description: LocalizedText | null;
  /** Buyers see caption and description only when approved. */
  textStatus: MediaTextStatus;
  moderatedById: string | null;
  moderatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const DEFAULT_MONGO_URL = "mongodb://127.0.0.1:27018/stroybazaar";

export interface MediaStore {
  db: Db;
  media: Collection<MediaDoc>;
  files: GridFSBucket;
  close(): Promise<void>;
}

const stores = new Map<string, Promise<MediaStore>>();

async function open(url: string): Promise<MediaStore> {
  const client = await new MongoClient(url, { serverSelectionTimeoutMS: 5000 }).connect();
  const db = client.db();
  const media = db.collection<MediaDoc>("media");
  await Promise.all([
    media.createIndex({ kind: 1, createdAt: -1 }),
    media.createIndex({ supplierId: 1, createdAt: -1 }),
    media.createIndex({ textStatus: 1, createdAt: 1 }),
  ]);
  return {
    db,
    media,
    files: new GridFSBucket(db, { bucketName: "images" }),
    close: async () => {
      stores.delete(url);
      await client.close();
    },
  };
}

/** The media store at `MONGO_URL` (or `url`), connected once per process. */
export function mediaStore(url = process.env.MONGO_URL ?? DEFAULT_MONGO_URL): Promise<MediaStore> {
  let store = stores.get(url);
  if (!store) {
    store = open(url);
    stores.set(url, store);
    store.catch(() => stores.delete(url));
  }
  return store;
}

/** The ObjectId for an id from a URL or request, or null when it can't be one. */
export function objectId(id: string): ObjectId | null {
  return /^[0-9a-f]{24}$/i.test(id) ? new ObjectId(id) : null;
}

/** Public base URL of media-api, where images are served from. */
export const mediaPublicUrl = () => (process.env.MEDIA_PUBLIC_URL ?? "http://localhost:4003").replace(/\/$/, "");

/** The URL an image is served at. */
export const mediaFileUrl = (id: ObjectId | string) => `${mediaPublicUrl()}/files/${id.toString()}`;

/** Media documents by id, for showing products' images; unknown or malformed ids are skipped. */
export async function findMediaByIds(ids: (string | null | undefined)[]): Promise<Map<string, MediaDoc>> {
  const objectIds = [...new Set(ids.filter((id): id is string => !!id))].map(objectId).filter((id) => id !== null);
  if (objectIds.length === 0) return new Map();
  const docs = await (await mediaStore()).media.find({ _id: { $in: objectIds } }).toArray();
  return new Map(docs.map((doc) => [doc._id.toHexString(), doc]));
}

/** A library image, or an upload of `supplierId`: the images that supplier may put on its products. */
export async function findUsableMedia(id: string, supplierId: string) {
  const _id = objectId(id);
  if (!_id) return null;
  const filter: Filter<MediaDoc> = { _id, $or: [{ kind: "library" }, { kind: "upload", supplierId }] };
  return (await mediaStore()).media.findOne(filter);
}

export { ObjectId };

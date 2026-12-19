-- Media moves to MongoDB (media-api): image files in GridFS, captions and descriptions in the
-- `media` collection. Product.mediaId stays, now holding a MongoDB ObjectId with no foreign key.
UPDATE "Product" SET "mediaId" = NULL WHERE "mediaId" IS NOT NULL;

ALTER TABLE "Product" DROP CONSTRAINT "Product_mediaId_fkey";

DROP TABLE "MediaAsset";

DROP TYPE "MediaKind";

DROP TYPE "MediaTextStatus";

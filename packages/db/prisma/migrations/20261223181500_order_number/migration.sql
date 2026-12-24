BEGIN;
CREATE SEQUENCE "Order_number_seq";
ALTER TABLE "Order" ADD COLUMN "number" INTEGER;
WITH numbered AS (SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt", "id")::integer AS n FROM "Order")
UPDATE "Order" AS o SET "number" = numbered.n FROM numbered WHERE o."id" = numbered."id";
SELECT setval('"Order_number_seq"', COALESCE((SELECT MAX("number") FROM "Order"), 1), EXISTS (SELECT 1 FROM "Order"));
ALTER SEQUENCE "Order_number_seq" OWNED BY "Order"."number";
ALTER TABLE "Order" ALTER COLUMN "number" SET NOT NULL, ALTER COLUMN "number" SET DEFAULT nextval('"Order_number_seq"');
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");
COMMIT;
-- A quote request may ask for something that isn't in the catalog: the buyer's own name and unit
-- instead of a product. Existing items all have a product and stay as they are.
-- AlterTable
ALTER TABLE "RfqItem" ALTER COLUMN "productId" DROP NOT NULL,
ADD COLUMN "customName" TEXT,
ADD COLUMN "customUnit" TEXT,
ADD COLUMN "description" TEXT;

-- Either a product or a typed name and unit, never both.
ALTER TABLE "RfqItem" ADD CONSTRAINT "RfqItem_product_or_custom" CHECK (
  ("productId" IS NOT NULL AND "customName" IS NULL AND "customUnit" IS NULL)
  OR ("productId" IS NULL AND "customName" IS NOT NULL AND "customUnit" IS NOT NULL)
);

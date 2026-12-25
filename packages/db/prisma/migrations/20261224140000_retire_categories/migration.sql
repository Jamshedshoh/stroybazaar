-- The flat categories give way to the catalog. A product keeps its old category id and free-text
-- unit for reference; the catalog import (mapLegacyProducts) gives it a product type and a selling unit.

-- DropForeignKey
ALTER TABLE "Product" DROP CONSTRAINT "Product_categoryId_fkey";

-- DropIndex
DROP INDEX "Product_categoryId_idx";

-- AlterTable: renamed, so no product loses its old values.
ALTER TABLE "Product" RENAME COLUMN "categoryId" TO "legacyCategoryId";
ALTER TABLE "Product" RENAME COLUMN "unit" TO "legacyUnit";
ALTER TABLE "Product" ALTER COLUMN "legacyUnit" DROP NOT NULL;

-- DropTable
DROP TABLE "Category";

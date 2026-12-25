-- CreateEnum
CREATE TYPE "CatalogLevel" AS ENUM ('department', 'category', 'group', 'subgroup', 'productType');

-- CreateEnum
CREATE TYPE "LabelFamily" AS ENUM ('P1', 'P2', 'P3', 'P4', 'P5', 'P6');

-- CreateEnum
CREATE TYPE "LabelFieldType" AS ENUM ('single', 'multi', 'number', 'boolean', 'text');

-- CreateEnum
CREATE TYPE "LabelRequirement" AS ENUM ('required', 'conditional', 'recommended', 'optional');

-- CreateEnum
CREATE TYPE "LabelValueStatus" AS ENUM ('approved', 'pending', 'retired');

-- DropForeignKey
ALTER TABLE "Product" DROP CONSTRAINT "Product_categoryId_fkey";

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "catalogNotice" TEXT,
ADD COLUMN     "incomplete" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "productTypeId" TEXT,
ADD COLUMN     "specs" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "typeNote" TEXT,
ADD COLUMN     "unitId" TEXT,
ALTER COLUMN "categoryId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "CatalogNode" (
    "id" TEXT NOT NULL,
    "level" "CatalogLevel" NOT NULL,
    "parentId" TEXT,
    "ancestorIds" TEXT[],
    "name" JSONB NOT NULL,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "passThrough" BOOLEAN NOT NULL DEFAULT false,
    "showOnHome" BOOLEAN NOT NULL DEFAULT false,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "linkToId" TEXT,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogNode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Label" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "description" JSONB,
    "family" "LabelFamily" NOT NULL,
    "fieldType" "LabelFieldType" NOT NULL,
    "unit" TEXT,
    "allowSuggestions" BOOLEAN NOT NULL DEFAULT false,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Label_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabelValue" (
    "id" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "LabelValueStatus" NOT NULL DEFAULT 'approved',
    "suggestedBySupplierId" TEXT,
    "mergedIntoId" TEXT,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LabelValue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductTypeLabel" (
    "productTypeId" TEXT NOT NULL,
    "labelId" TEXT NOT NULL,
    "requirement" "LabelRequirement" NOT NULL DEFAULT 'optional',
    "conditionLabel" TEXT,
    "conditionValue" TEXT,
    "values" TEXT[],
    "filter" BOOLEAN NOT NULL DEFAULT false,
    "shownOnPage" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductTypeLabel_pkey" PRIMARY KEY ("productTypeId","labelId")
);

-- CreateTable
CREATE TABLE "SellUnit" (
    "id" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "aliases" TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "needsReview" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellUnit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogNode_parentId_idx" ON "CatalogNode"("parentId");

-- CreateIndex
CREATE INDEX "CatalogNode_level_idx" ON "CatalogNode"("level");

-- CreateIndex
CREATE INDEX "LabelValue_status_idx" ON "LabelValue"("status");

-- CreateIndex
CREATE UNIQUE INDEX "LabelValue_labelId_key_key" ON "LabelValue"("labelId", "key");

-- CreateIndex
CREATE INDEX "ProductTypeLabel_labelId_idx" ON "ProductTypeLabel"("labelId");

-- CreateIndex
CREATE INDEX "Product_productTypeId_idx" ON "Product"("productTypeId");

-- CreateIndex
CREATE INDEX "Product_unitId_idx" ON "Product"("unitId");

-- AddForeignKey
ALTER TABLE "CatalogNode" ADD CONSTRAINT "CatalogNode_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "CatalogNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CatalogNode" ADD CONSTRAINT "CatalogNode_linkToId_fkey" FOREIGN KEY ("linkToId") REFERENCES "CatalogNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabelValue" ADD CONSTRAINT "LabelValue_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "Label"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabelValue" ADD CONSTRAINT "LabelValue_suggestedBySupplierId_fkey" FOREIGN KEY ("suggestedBySupplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductTypeLabel" ADD CONSTRAINT "ProductTypeLabel_productTypeId_fkey" FOREIGN KEY ("productTypeId") REFERENCES "CatalogNode"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductTypeLabel" ADD CONSTRAINT "ProductTypeLabel_labelId_fkey" FOREIGN KEY ("labelId") REFERENCES "Label"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_productTypeId_fkey" FOREIGN KEY ("productTypeId") REFERENCES "CatalogNode"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "SellUnit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Buyer filters query products by their specs.
CREATE INDEX "Product_specs_gin" ON "Product" USING GIN ("specs" jsonb_path_ops);

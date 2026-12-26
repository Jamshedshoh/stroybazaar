-- Supplier capabilities admins switch (Off / chosen suppliers / all verified suppliers) and the
-- campaign limits. No rows are inserted: a missing flag reads as off, a missing settings row as the
-- defaults.
-- CreateEnum
CREATE TYPE "FeatureMode" AS ENUM ('off', 'chosen', 'all');

-- CreateTable
CREATE TABLE "FeatureFlag" (
    "key" TEXT NOT NULL,
    "mode" "FeatureMode" NOT NULL DEFAULT 'off',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "FeatureFlagSupplier" (
    "key" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,

    CONSTRAINT "FeatureFlagSupplier_pkey" PRIMARY KEY ("key","supplierId")
);

-- CreateTable
CREATE TABLE "PromotionSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "maxDiscountPercent" INTEGER NOT NULL DEFAULT 50,
    "campaignsNeedApproval" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "PromotionSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeatureFlagSupplier_supplierId_idx" ON "FeatureFlagSupplier"("supplierId");

-- AddForeignKey
ALTER TABLE "FeatureFlagSupplier" ADD CONSTRAINT "FeatureFlagSupplier_key_fkey" FOREIGN KEY ("key") REFERENCES "FeatureFlag"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeatureFlagSupplier" ADD CONSTRAINT "FeatureFlagSupplier_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

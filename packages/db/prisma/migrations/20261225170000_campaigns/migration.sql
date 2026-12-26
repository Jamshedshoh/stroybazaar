-- Supplier campaigns: a percent off or a sale price per product, for a run of Tajikistan dates.
-- CreateEnum
CREATE TYPE "CampaignKind" AS ENUM ('percent', 'fixedPrice');

-- CreateEnum
CREATE TYPE "CampaignStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled', 'ended');

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "title" JSONB NOT NULL,
    "kind" "CampaignKind" NOT NULL,
    "percent" INTEGER,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "status" "CampaignStatus" NOT NULL,
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CampaignProduct" (
    "campaignId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "salePrice" DECIMAL(12,2),

    CONSTRAINT "CampaignProduct_pkey" PRIMARY KEY ("campaignId","productId")
);

-- CreateIndex
CREATE INDEX "Campaign_supplierId_endsOn_idx" ON "Campaign"("supplierId", "endsOn");

-- CreateIndex
CREATE INDEX "Campaign_status_endsOn_idx" ON "Campaign"("status", "endsOn");

-- CreateIndex
CREATE INDEX "CampaignProduct_productId_idx" ON "CampaignProduct"("productId");

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignProduct" ADD CONSTRAINT "CampaignProduct_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CampaignProduct" ADD CONSTRAINT "CampaignProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

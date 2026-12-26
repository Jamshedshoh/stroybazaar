-- Order lines keep the price before any campaign and the campaign that lowered it. Existing lines
-- had no campaign, so their regular price is the price paid.
-- AlterTable
ALTER TABLE "OrderLine" ADD COLUMN "regularUnitPrice" DECIMAL(12,2);
UPDATE "OrderLine" SET "regularUnitPrice" = "unitPrice";
ALTER TABLE "OrderLine" ALTER COLUMN "regularUnitPrice" SET NOT NULL;
ALTER TABLE "OrderLine" ADD COLUMN "campaignId" TEXT;

-- CreateIndex
CREATE INDEX "OrderLine_campaignId_idx" ON "OrderLine"("campaignId");

-- AddForeignKey
ALTER TABLE "OrderLine" ADD CONSTRAINT "OrderLine_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Campaigns go live without an admin's approval: one still waiting goes live, a rejected one counts
-- as cancelled, and the review fields and the approval switch go.
UPDATE "Campaign" SET "status" = 'approved' WHERE "status" = 'pending';
UPDATE "Campaign" SET "status" = 'cancelled' WHERE "status" = 'rejected';

-- AlterEnum
ALTER TYPE "CampaignStatus" RENAME TO "CampaignStatus_old";
CREATE TYPE "CampaignStatus" AS ENUM ('active', 'cancelled', 'ended');
ALTER TABLE "Campaign"
  ALTER COLUMN "status" TYPE "CampaignStatus"
  USING (CASE "status"::text WHEN 'approved' THEN 'active' ELSE "status"::text END)::"CampaignStatus";
DROP TYPE "CampaignStatus_old";

-- AlterTable
ALTER TABLE "Campaign" DROP COLUMN "reviewNote",
DROP COLUMN "reviewedAt",
DROP COLUMN "reviewedById";

-- AlterTable
ALTER TABLE "PromotionSettings" DROP COLUMN "campaignsNeedApproval";

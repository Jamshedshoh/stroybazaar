ALTER TABLE "AssistantSettings" ADD COLUMN "userDailyTokens" INTEGER NOT NULL DEFAULT 10000,
ADD COLUMN "userFreeze" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX "AssistantUsage_userId_createdAt_idx" ON "AssistantUsage"("userId", "createdAt");

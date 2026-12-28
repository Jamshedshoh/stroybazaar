-- The Help pages: FAQ sections and entries for buyers and suppliers, and the Telegram links.
-- CreateEnum
CREATE TYPE "HelpAudience" AS ENUM ('buyer', 'supplier');

-- CreateTable
CREATE TABLE "FaqSection" (
    "id" TEXT NOT NULL,
    "audience" "HelpAudience" NOT NULL,
    "title" JSONB NOT NULL,
    "position" INTEGER NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "FaqSection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaqEntry" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "question" JSONB NOT NULL,
    "answer" JSONB NOT NULL,
    "position" INTEGER NOT NULL,
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "FaqEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HelpSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "newsUrl" TEXT,
    "buyerGroupUrl" TEXT,
    "supplierGroupUrl" TEXT,
    "supportUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "HelpSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FaqSection_audience_position_idx" ON "FaqSection"("audience", "position");

-- CreateIndex
CREATE INDEX "FaqEntry_sectionId_position_idx" ON "FaqEntry"("sectionId", "position");

-- AddForeignKey
ALTER TABLE "FaqEntry" ADD CONSTRAINT "FaqEntry_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "FaqSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;


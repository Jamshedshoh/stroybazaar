-- The admin switch for empty catalog branches. No row is inserted: a missing row reads as the
-- defaults (empty branches shown).
-- CreateTable
CREATE TABLE "CatalogSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "showEmptyBranches" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "CatalogSettings_pkey" PRIMARY KEY ("id")
);

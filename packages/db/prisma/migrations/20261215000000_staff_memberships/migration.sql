-- One user can be staff of several suppliers: the single "User.supplierId" link becomes a membership table.

-- CreateTable
CREATE TABLE "StaffMembership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffMembership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StaffMembership_supplierId_idx" ON "StaffMembership"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffMembership_userId_supplierId_key" ON "StaffMembership"("userId", "supplierId");

-- AddForeignKey
ALTER TABLE "StaffMembership" ADD CONSTRAINT "StaffMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffMembership" ADD CONSTRAINT "StaffMembership_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep every existing staff link as a membership.
INSERT INTO "StaffMembership" ("id", "userId", "supplierId", "createdAt")
SELECT 'sm_' || "id", "id", "supplierId", "createdAt" FROM "User" WHERE "supplierId" IS NOT NULL;

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_supplierId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "supplierId";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "phoneVerifiedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AuthSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "signUpCode" BOOLEAN NOT NULL DEFAULT true,
    "signInCode" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "AuthSettings_pkey" PRIMARY KEY ("id")
);


-- Every way in so far sent a code to the phone, so existing accounts count as verified.
UPDATE "User" SET "phoneVerifiedAt" = "createdAt";

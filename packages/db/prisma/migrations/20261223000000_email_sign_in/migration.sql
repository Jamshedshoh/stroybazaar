-- Email sign-in: an optional email and password hash on the account, and codes sent by email.

-- CreateEnum
CREATE TYPE "OtpChannel" AS ENUM ('sms', 'email');

-- CreateEnum
CREATE TYPE "OtpPurpose" AS ENUM ('login', 'link_email');

-- AlterTable
ALTER TABLE "User" ADD COLUMN "email" TEXT,
ADD COLUMN "passwordHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- Existing codes were all SMS login codes: keep them, renaming phone to target.
ALTER TABLE "OtpCode" RENAME COLUMN "phone" TO "target";
ALTER TABLE "OtpCode" ADD COLUMN "channel" "OtpChannel" NOT NULL DEFAULT 'sms',
ADD COLUMN "purpose" "OtpPurpose" NOT NULL DEFAULT 'login',
ADD COLUMN "userId" TEXT;

-- RenameIndex
ALTER INDEX "OtpCode_phone_createdAt_idx" RENAME TO "OtpCode_target_createdAt_idx";

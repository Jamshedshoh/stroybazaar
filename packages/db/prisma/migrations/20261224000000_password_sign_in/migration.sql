-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'signup';
ALTER TYPE "OtpPurpose" ADD VALUE 'password_reset';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "tokenVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failedLogins" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lockedUntil" TIMESTAMP(3);

-- CreateEnum
CREATE TYPE "PaymentKind" AS ENUM ('booking', 'pass');

-- CreateEnum
CREATE TYPE "PayMethod" AS ENUM ('korti_milli', 'wallet', 'visa', 'mastercard');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('waiting', 'paid', 'failed', 'refund_due', 'refunding', 'refunded');

-- CreateEnum
CREATE TYPE "PassSource" AS ENUM ('trial', 'paid', 'gift');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "BookingStatus" ADD VALUE 'waiting';
ALTER TYPE "BookingStatus" ADD VALUE 'unpaid';

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "payBy" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "AssistantUsage" ADD COLUMN     "onPass" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "orderNo" TEXT NOT NULL,
    "kind" "PaymentKind" NOT NULL,
    "supplierId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bookingId" TEXT,
    "feature" TEXT,
    "groupId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" "PayMethod" NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'waiting',
    "transactionId" TEXT,
    "nextCheckAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "refundAmount" DECIMAL(12,2),
    "refundReason" TEXT,
    "refundByHand" BOOLEAN NOT NULL DEFAULT false,
    "refundAskedAt" TIMESTAMP(3),
    "refundReference" TEXT,
    "refundedById" TEXT,
    "refundedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentEvent" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PremiumPass" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "source" "PassSource" NOT NULL,
    "paymentId" TEXT,
    "givenById" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "reminded" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PremiumPass_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "adsOn" BOOLEAN NOT NULL DEFAULT false,
    "premiumOn" BOOLEAN NOT NULL DEFAULT false,
    "cardsOn" BOOLEAN NOT NULL DEFAULT false,
    "trialDays" INTEGER NOT NULL DEFAULT 30,
    "passUsd" DECIMAL(8,2) NOT NULL DEFAULT 5,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "PaymentSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PremiumPrice" (
    "feature" TEXT NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,
    "on" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "PremiumPrice_pkey" PRIMARY KEY ("feature")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderNo_key" ON "Payment"("orderNo");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_refundReference_key" ON "Payment"("refundReference");

-- CreateIndex
CREATE INDEX "Payment_supplierId_createdAt_idx" ON "Payment"("supplierId", "createdAt");

-- CreateIndex
CREATE INDEX "Payment_status_nextCheckAt_idx" ON "Payment"("status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "Payment_bookingId_idx" ON "Payment"("bookingId");

-- CreateIndex
CREATE INDEX "Payment_groupId_idx" ON "Payment"("groupId");

-- CreateIndex
CREATE INDEX "Payment_transactionId_idx" ON "Payment"("transactionId");

-- CreateIndex
CREATE INDEX "PaymentEvent_paymentId_createdAt_idx" ON "PaymentEvent"("paymentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PremiumPass_paymentId_key" ON "PremiumPass"("paymentId");

-- CreateIndex
CREATE INDEX "PremiumPass_supplierId_feature_endsAt_idx" ON "PremiumPass"("supplierId", "feature", "endsAt");

-- CreateIndex
CREATE INDEX "PremiumPass_endsAt_idx" ON "PremiumPass"("endsAt");

-- CreateIndex
CREATE INDEX "Booking_status_payBy_idx" ON "Booking"("status", "payBy");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PremiumPass" ADD CONSTRAINT "PremiumPass_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PremiumPass" ADD CONSTRAINT "PremiumPass_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One trial for each supplier and feature.
CREATE UNIQUE INDEX "PremiumPass_one_trial" ON "PremiumPass"("supplierId", "feature") WHERE "source" = 'trial';

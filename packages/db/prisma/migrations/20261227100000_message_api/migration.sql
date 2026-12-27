-- message-api: devices for push, the message log, and the prices its costs use.

-- CreateEnum
CREATE TYPE "MessageChannel" AS ENUM ('sms', 'email', 'push');

-- CreateEnum
CREATE TYPE "MessageStatus" AS ENUM ('sent', 'failed', 'delivered', 'undelivered');

-- CreateEnum
CREATE TYPE "DeviceApp" AS ENUM ('buyer', 'supplier');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('ios', 'android');

-- CreateTable
CREATE TABLE "Device" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "app" "DeviceApp" NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "pushToken" TEXT NOT NULL,
    "appVersion" TEXT,
    "tokenVersion" INTEGER NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channel" "MessageChannel" NOT NULL,
    "provider" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "caller" TEXT NOT NULL,
    "userId" TEXT,
    "recipient" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "subject" TEXT,
    "title" TEXT,
    "confidential" BOOLEAN NOT NULL DEFAULT false,
    "status" "MessageStatus" NOT NULL,
    "providerMessageId" TEXT,
    "parts" INTEGER NOT NULL DEFAULT 1,
    "cost" DECIMAL(12,4) NOT NULL,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "deliveryCheckedAt" TIMESTAMP(3),

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "smsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0.05,
    "emailPrice" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "MessageSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Device_deviceId_key" ON "Device"("deviceId");

-- CreateIndex
CREATE INDEX "Device_userId_idx" ON "Device"("userId");

-- CreateIndex
CREATE INDEX "Message_createdAt_idx" ON "Message"("createdAt");

-- CreateIndex
CREATE INDEX "Message_channel_createdAt_idx" ON "Message"("channel", "createdAt");

-- CreateIndex
CREATE INDEX "Message_status_channel_createdAt_idx" ON "Message"("status", "channel", "createdAt");

-- AddForeignKey
ALTER TABLE "Device" ADD CONSTRAINT "Device_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

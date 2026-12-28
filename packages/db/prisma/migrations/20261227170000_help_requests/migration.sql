-- CreateEnum
CREATE TYPE "HelpTopic" AS ENUM ('order', 'account', 'products', 'other');

-- CreateEnum
CREATE TYPE "HelpRequestStatus" AS ENUM ('new', 'open', 'waiting', 'closed');

-- CreateEnum
CREATE TYPE "HelpRequestSource" AS ENUM ('telegram', 'website', 'app');

-- CreateEnum
CREATE TYPE "HelpAuthor" AS ENUM ('person', 'admin');

-- CreateTable
CREATE TABLE "HelpRequest" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "audience" "HelpAudience" NOT NULL,
    "topic" "HelpTopic" NOT NULL,
    "status" "HelpRequestStatus" NOT NULL DEFAULT 'new',
    "source" "HelpRequestSource" NOT NULL,
    "userId" TEXT,
    "supplierId" TEXT,
    "orderId" TEXT,
    "telegramContactId" TEXT,
    "assigneeId" TEXT,
    "personSeenAt" TIMESTAMP(3),
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HelpRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HelpRequestMessage" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "author" "HelpAuthor" NOT NULL,
    "authorId" TEXT,
    "text" TEXT NOT NULL,
    "deliveryError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HelpRequestMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramContact" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "username" TEXT,
    "language" "Language",
    "audience" "HelpAudience",
    "phone" TEXT,
    "userId" TEXT,
    "blockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TelegramContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TelegramUpdate" (
    "updateId" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TelegramUpdate_pkey" PRIMARY KEY ("updateId")
);

-- CreateIndex
CREATE UNIQUE INDEX "HelpRequest_number_key" ON "HelpRequest"("number");

-- CreateIndex
CREATE INDEX "HelpRequest_status_lastMessageAt_idx" ON "HelpRequest"("status", "lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "HelpRequest_userId_lastMessageAt_idx" ON "HelpRequest"("userId", "lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "HelpRequest_supplierId_lastMessageAt_idx" ON "HelpRequest"("supplierId", "lastMessageAt" DESC);

-- CreateIndex
CREATE INDEX "HelpRequest_telegramContactId_createdAt_idx" ON "HelpRequest"("telegramContactId", "createdAt");

-- CreateIndex
CREATE INDEX "HelpRequestMessage_requestId_createdAt_idx" ON "HelpRequestMessage"("requestId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TelegramContact_chatId_key" ON "TelegramContact"("chatId");

-- CreateIndex
CREATE INDEX "TelegramContact_userId_idx" ON "TelegramContact"("userId");

-- CreateIndex
CREATE INDEX "TelegramUpdate_createdAt_idx" ON "TelegramUpdate"("createdAt");

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_telegramContactId_fkey" FOREIGN KEY ("telegramContactId") REFERENCES "TelegramContact"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequest" ADD CONSTRAINT "HelpRequest_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequestMessage" ADD CONSTRAINT "HelpRequestMessage_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HelpRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HelpRequestMessage" ADD CONSTRAINT "HelpRequestMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TelegramContact" ADD CONSTRAINT "TelegramContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


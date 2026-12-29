-- CreateEnum
CREATE TYPE "AssistantCardStatus" AS ENUM ('open', 'saving', 'done', 'failed', 'unknown', 'replaced');

-- CreateTable
CREATE TABLE "AssistantSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "dailyUsd" DECIMAL(8,2) NOT NULL DEFAULT 1,
    "monthlyUsd" DECIMAL(8,2) NOT NULL DEFAULT 50,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "AssistantSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantConversation" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workingSince" TIMESTAMP(3),
    "failure" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistantConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "content" JSON NOT NULL,
    "shown" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantCard" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "turnSeq" INTEGER NOT NULL,
    "card" JSONB NOT NULL,
    "status" "AssistantCardStatus" NOT NULL DEFAULT 'open',
    "savingSince" TIMESTAMP(3),
    "mediaId" TEXT,
    "resultId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantFile" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistantUsage" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL,
    "outputTokens" INTEGER NOT NULL,
    "cacheReadTokens" INTEGER NOT NULL,
    "cacheWriteTokens" INTEGER NOT NULL,
    "costUsd" DECIMAL(12,6) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistantUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AssistantConversation_supplierId_userId_updatedAt_idx" ON "AssistantConversation"("supplierId", "userId", "updatedAt" DESC);

-- CreateIndex
CREATE INDEX "AssistantConversation_updatedAt_idx" ON "AssistantConversation"("updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantMessage_conversationId_seq_key" ON "AssistantMessage"("conversationId", "seq");

-- CreateIndex
CREATE INDEX "AssistantCard_conversationId_createdAt_idx" ON "AssistantCard"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantFile_conversationId_idx" ON "AssistantFile"("conversationId");

-- CreateIndex
CREATE INDEX "AssistantFile_supplierId_userId_createdAt_idx" ON "AssistantFile"("supplierId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantUsage_createdAt_idx" ON "AssistantUsage"("createdAt");

-- CreateIndex
CREATE INDEX "AssistantUsage_supplierId_createdAt_idx" ON "AssistantUsage"("supplierId", "createdAt");

-- AddForeignKey
ALTER TABLE "AssistantConversation" ADD CONSTRAINT "AssistantConversation_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantConversation" ADD CONSTRAINT "AssistantConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantMessage" ADD CONSTRAINT "AssistantMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantCard" ADD CONSTRAINT "AssistantCard_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistantFile" ADD CONSTRAINT "AssistantFile_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The SMS provider admins chose on the Messages page (one row; none means SMS_PROVIDER's).
-- CreateTable
CREATE TABLE "SmsProviderChoice" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL,
    "changedById" TEXT NOT NULL,

    CONSTRAINT "SmsProviderChoice_pkey" PRIMARY KEY ("id")
);


-- An admin says they send a refund before sending it.
ALTER TABLE "Payment" ADD COLUMN "sendingAt" TIMESTAMP(3), ADD COLUMN "sendingById" TEXT;

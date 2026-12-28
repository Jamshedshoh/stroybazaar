-- SMS codes through Twilio Verify: message-api marks the sends Twilio made its own code for, and auth-api keeps
-- such a code by message id instead of a hash.
ALTER TABLE "Message" ADD COLUMN "providerCode" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "OtpCode" ADD COLUMN "messageId" TEXT;
ALTER TABLE "OtpCode" ALTER COLUMN "codeHash" DROP NOT NULL;

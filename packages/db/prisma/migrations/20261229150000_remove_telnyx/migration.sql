-- Telnyx is no longer an SMS provider (owner, 2026-12-29). Where admins had chosen it, SMS go back to
-- SMS_PROVIDER's, and other countries to none. Messages it sent stay in the log.
DELETE FROM "SmsProviderChoice" WHERE "provider" = 'telnyx';
DELETE FROM "SmsOtherCountriesChoice" WHERE "provider" = 'telnyx';

-- AlterTable
ALTER TABLE "MessageSettings" DROP COLUMN "telnyxSmsPartPrice";

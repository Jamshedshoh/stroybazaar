-- Backup SMS providers' prices per SMS part (TJS); 0 until an admin sets them.
ALTER TABLE "MessageSettings" ADD COLUMN "twilioSmsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0,
ADD COLUMN "telnyxSmsPartPrice" DECIMAL(12,4) NOT NULL DEFAULT 0;

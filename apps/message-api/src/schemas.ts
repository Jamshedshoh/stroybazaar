import { z } from "@stroybazaar/server";
import { COUNTRY_IDS, MESSAGE_PURPOSES } from "@stroybazaar/shared";
import { SMS_PROVIDER_NAMES } from "./providers/types";
import { OTHER_COUNTRIES_PROVIDERS } from "./sms-choice";

export const Channel = z.enum(["sms", "email", "push", "telegram"]).openapi("MessageChannel");

const Phone = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be in E.164 format, e.g. +992925550101")
  .openapi({ example: "+992925550101", description: "E.164 format." });

const Email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address")
  .openapi({ example: "ali@example.com", description: "Stored lowercase." });

const Purpose = z.enum(MESSAGE_PURPOSES).openapi("MessagePurpose", { description: "What the message is for; the log groups costs by it." });

const Confidential = z
  .boolean()
  .optional()
  .openapi({ description: "The message carries a code: the log keeps it with every run of 4 or more digits hidden, and OsonSMS doesn't keep the text." });

const UserId = z.string().min(1).optional().openapi({ description: "Whose message it is, when the caller knows; links the log to the account." });

const SmsRequest = z
  .object({
    channel: z.literal("sms"),
    to: z.object({ phone: Phone }),
    purpose: Purpose,
    text: z.string().min(1).max(1000),
    confidential: Confidential,
    userId: UserId,
    oneTimeCode: z.boolean().optional().openapi({
      description: "This SMS carries a one-time code: a provider that sends its own codes (Twilio Verify) sends its code instead of `text`.",
    }),
  })
  .openapi("SmsMessageRequest");

const EmailRequest = z
  .object({
    channel: z.literal("email"),
    to: z.object({ email: Email }),
    purpose: Purpose,
    subject: z.string().min(1).max(200),
    text: z.string().min(1).max(10_000),
    confidential: Confidential,
    userId: UserId,
  })
  .openapi("EmailMessageRequest");

const PushRequest = z
  .object({
    channel: z.literal("push"),
    to: z.object({
      userId: z.string().min(1),
      app: z.enum(["buyer", "supplier"]).optional().openapi({ description: "Only this app's devices; both apps when left out." }),
    }),
    purpose: Purpose,
    title: z.string().min(1).max(100),
    text: z.string().min(1).max(1000),
    data: z.record(z.string(), z.unknown()).optional().openapi({ description: "Sent with the push for the app to read." }),
  })
  .openapi("PushMessageRequest");

const TelegramRequest = z
  .object({
    channel: z.literal("telegram"),
    to: z.object({
      chatId: z
        .string()
        .regex(/^-?\d{1,20}$/, "chatId must be a Telegram chat id")
        .openapi({ example: "987654321", description: "The chat's id, as text: the chat must have started the bot." }),
    }),
    purpose: Purpose,
    text: z.string().min(1).max(1000),
    confidential: Confidential,
    userId: UserId,
  })
  .openapi("TelegramMessageRequest", { description: "Through the StroyBazaar bot (TELEGRAM_BOT_TOKEN); free." });

export const SendMessageRequest = z
  .discriminatedUnion("channel", [SmsRequest, EmailRequest, PushRequest, TelegramRequest])
  .openapi("SendMessageRequest");

export const MessageSummary = z
  .object({
    id: z.string(),
    channel: Channel,
    provider: z.string().openapi({ example: "osonsms" }),
    status: z.enum(["sent", "failed"]),
    parts: z.number().int().openapi({ description: "SMS parts billed; 1 for email and push." }),
    recipient: z.string().openapi({ description: "The phone, the lowercase email address, the device id, or the Telegram chat id." }),
    providerCode: z.boolean().openapi({
      description: "The provider sent its own code instead of the text: check what the person types with `POST /messages/{id}/code-check`.",
    }),
  })
  .openapi("MessageSummary");

export const SendMessageResult = z.object({ messages: z.array(MessageSummary) }).openapi("SendMessageResult");

export const MessageParams = z.object({ id: z.string().min(1).max(100) });

export const CodeCheckRequest = z
  .object({ code: z.string().regex(/^\d{4,10}$/).openapi({ example: "123456", description: "The code the person typed." }) })
  .openapi("CodeCheckRequest");

export const CodeCheckResult = z
  .object({ approved: z.boolean().openapi({ description: "The code is the one the provider sent, and it is now used up." }) })
  .openapi("CodeCheckResult");

export const ServiceKeyHeaders = z.object({
  "x-service-key": z.string().optional().openapi({ description: "The calling service's key, one of MESSAGE_API_KEYS." }),
});

const DeviceId = z
  .string()
  .min(16)
  .max(100)
  .openapi({ example: "3f0c1a7e-4b2d-4c55-9e1a-2b7d8c9f0a11", description: "Made by the app once and kept on the phone." });

export const RecordDeviceRequest = z
  .object({
    deviceId: DeviceId,
    app: z.enum(["buyer", "supplier"]),
    platform: z.enum(["ios", "android"]),
    pushToken: z
      .string()
      .max(200)
      .regex(/^Expo(nent)?PushToken\[.+\]$/, "Must be an Expo push token, ExponentPushToken[...]")
      .openapi({ example: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]" }),
    appVersion: z.string().max(50).optional().openapi({ example: "1.2.0" }),
  })
  .openapi("RecordDeviceRequest");

export const RecordDeviceResult = z.object({ deviceId: z.string() }).openapi("RecordDeviceResult");

export const DeviceParams = z.object({ deviceId: z.string().min(1).max(100) });

// --- Admin ---

const DateTime = z.string().openapi({ format: "date-time" });
const Money = z.number().openapi({ description: "TJS (Somoni)." });
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "A date as YYYY-MM-DD.")
  .openapi({ format: "date", example: "2026-12-27", description: "A day in Tajikistan time (UTC+5)." });
const Status = z.enum(["sent", "failed", "delivered", "undelivered"]).openapi("MessageStatus");

const SmsProviderName = z.enum(SMS_PROVIDER_NAMES).openapi("SmsProviderName");
const Balance = z.object({
  amount: z.number(),
  currency: z.string().openapi({ example: "TJS", description: "ISO 4217: TJS for OsonSMS, the account's currency for Twilio and Telnyx." }),
});
const AdminRef = z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() });

export const SmsProviderChoice = z
  .object({
    active: z.string().openapi({ example: "osonsms", description: "The provider the next SMS goes through (console before any is set up)." }),
    // Its own enum: a nullable SmsProviderName would make the shared component nullable everywhere.
    chosen: z.enum(SMS_PROVIDER_NAMES).nullable().openapi({
      description:
        "The provider admins last switched to; null before the first switch. Differs from active while it isn't set up: SMS then go through SMS_PROVIDER's, and go back to it once its settings return.",
    }),
    changedAt: DateTime.nullable().openapi({ description: "When an admin last switched; null before the first switch." }),
    changedBy: AdminRef.nullable(),
  })
  .openapi("SmsProviderChoice");

export const SmsProviderRequest = z.object({ provider: SmsProviderName }).openapi("SmsProviderRequest");

const OtherCountriesProvider = z.enum(OTHER_COUNTRIES_PROVIDERS);

export const OtherCountriesChoice = z
  .object({
    chosen: OtherCountriesProvider.nullable().openapi({ description: "What admins chose for other countries; null: none (or never chosen)." }),
    active: z.string().nullable().openapi({
      example: "twilio",
      description: "The provider numbers the main one doesn't reach go through now: the chosen one while it is set up, else null (they get no SMS).",
    }),
    changedAt: DateTime.nullable(),
    changedBy: AdminRef.nullable(),
  })
  .openapi("OtherCountriesChoice");

export const OtherCountriesRequest = z
  .object({ provider: OtherCountriesProvider.nullable().openapi({ description: "null: none." }) })
  .openapi("OtherCountriesRequest");

export const AdminOverview = z
  .object({
    channels: z.array(
      z.object({
        channel: Channel,
        provider: z.string().openapi({ example: "osonsms" }),
        logOnly: z.boolean().openapi({ description: "The console provider: messages are only written to the service's log, nobody gets them." }),
        month: z
          .object({ count: z.number().int(), failed: z.number().int(), cost: Money })
          .openapi({ description: "This calendar month in Tajikistan time." }),
      }),
    ),
    balance: Balance.extend({ provider: z.string() })
      .nullable()
      .openapi({ description: "The active SMS provider's balance; null when it has none or didn't answer." }),
    smsProviders: SmsProviderChoice.extend({
      options: z.array(
        z.object({
          name: SmsProviderName,
          ready: z.boolean().openapi({ description: "Its settings are complete: it can be switched to." }),
          missing: z.array(z.string()).openapi({ description: "The settings it lacks, by name.", example: ["TWILIO_FROM"] }),
          balance: Balance.nullable().openapi({ description: "Null when not ready, or it didn't answer." }),
        }),
      ),
      otherCountries: OtherCountriesChoice,
      reach: z.array(z.enum(COUNTRY_IDS)).openapi({
        example: ["tj"],
        description: "The countries (packages/shared countries.ts) an SMS reaches now, through the main provider or the one for other countries.",
      }),
    }).openapi({ description: "The SMS providers admins can switch between, in a fixed order." }),
  })
  .openapi("MessageOverview");

export const MessagesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(50),
  channel: Channel.optional(),
  status: Status.optional(),
  purpose: Purpose.optional(),
  from: Day.optional().openapi({ description: "First day, inclusive (Tajikistan time)." }),
  to: Day.optional().openapi({ description: "Last day, inclusive (Tajikistan time)." }),
  q: z.string().trim().max(100).optional().openapi({ description: "Part of a phone number, email address or device id." }),
});

export const MessageItem = z
  .object({
    id: z.string(),
    createdAt: DateTime,
    channel: Channel,
    provider: z.string(),
    purpose: z.string(),
    caller: z.string().openapi({ description: "The sending service, or admin:<userId> for a test send." }),
    userId: z.string().nullable(),
    recipient: z.string(),
    text: z.string().openapi({ description: "Codes are stored hidden (••••)." }),
    subject: z.string().nullable(),
    title: z.string().nullable(),
    status: Status,
    parts: z.number().int(),
    cost: Money,
    errorCode: z.string().nullable(),
    errorMessage: z.string().nullable(),
  })
  .openapi("MessageItem");

export const MessagePage = z
  .object({ items: z.array(MessageItem), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() })
  .openapi("MessagePage");

const Price = z.number().min(0).max(10_000);

export const MessageSettings = z
  .object({
    smsPartPrice: Money.openapi({ description: "TJS per SMS part through OsonSMS (and the console)." }),
    twilioSmsPartPrice: Money.openapi({ description: "TJS per SMS part through Twilio, the backup." }),
    telnyxSmsPartPrice: Money.openapi({ description: "TJS per SMS part through Telnyx, the backup." }),
    emailPrice: Money.openapi({ description: "TJS per email." }),
    updatedAt: DateTime.nullable(),
    updatedBy: z.object({ id: z.string(), name: z.string().nullable(), phone: z.string() }).nullable(),
  })
  .openapi("MessageSettings");

export const MessageSettingsRequest = z
  .object({ smsPartPrice: Price, twilioSmsPartPrice: Price, telnyxSmsPartPrice: Price, emailPrice: Price })
  .openapi("MessageSettingsRequest");

const TestText = z.string().trim().min(1).max(500);

export const TestMessageRequest = z
  .discriminatedUnion("channel", [
    z.object({ channel: z.literal("sms"), phone: Phone, text: TestText }),
    z.object({ channel: z.literal("email"), email: Email, text: TestText }),
    z.object({ channel: z.literal("push"), userId: z.string().min(1), text: TestText }),
  ])
  .openapi("TestMessageRequest");

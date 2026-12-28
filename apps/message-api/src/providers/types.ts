// What every provider of a channel does. Adding a provider means implementing one of these and adding its
// settings in config.ts; the services that send never change.

export type SendResult = {
  /** The provider's id for the message (OsonSMS msg_id, Twilio sid, Telnyx id, SMTP message id, Expo ticket id), when it gives one. */
  providerMessageId: string | null;
  /** SMS parts billed; 1 for email and push. */
  parts: number;
};

/** A provider refused or failed a send. `retriable`: the same message may be sent again with the same id. */
export class ProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly retriable: boolean,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

/** What a delivery report says: still on its way (sent), delivered, or not delivered. */
export type DeliveryState = "sent" | "delivered" | "undelivered";

/** A provider's own one-time codes (Twilio Verify): it makes the code, sends it and checks it. */
export interface CodeVerifier {
  /** Starts a code to `phone` (Twilio repeats the same code within its 10 minutes); providerMessageId is the verification SID. */
  start(phone: string): Promise<SendResult>;
  /** Whether `code` is the code sent to `phone`. Throws ProviderError when the provider can't tell. */
  check(phone: string, code: string): Promise<boolean>;
}

export interface SmsProvider {
  name: string;
  /** Whether this provider can reach the E.164 number. */
  serves(phone: string): boolean;
  /** `id` is message-api's message id, unique per message: providers use it to avoid sending twice. */
  send(m: { id: string; phone: string; text: string; confidential: boolean }): Promise<SendResult>;
  status?(providerMessageId: string): Promise<DeliveryState>;
  /** Sends one-time codes its own way instead of our text: Twilio with TWILIO_VERIFY_SERVICE_SID. */
  verify?: CodeVerifier;
  /** What is left on the account, in `currency` (ISO 4217: TJS for OsonSMS, USD for a dollar account). */
  balance?(): Promise<{ amount: number; currency: string }>;
}

export interface EmailProvider {
  name: string;
  send(m: { id: string; to: string; subject: string; text: string }): Promise<SendResult>;
}

export interface PushProvider {
  name: string;
  send(m: { id: string; pushToken: string; title: string; text: string; data?: Record<string, unknown> }): Promise<SendResult>;
  /** Delivery receipts for ticket ids (providerMessageId), keyed by id; ids without a receipt yet are left out. */
  receipts?(ids: string[]): Promise<Record<string, { ok: true } | { ok: false; error: string }>>;
}

export interface TelegramProvider {
  name: string;
  /** `chatId`: Telegram's chat id, as text. */
  send(m: { id: string; chatId: string; text: string }): Promise<SendResult>;
}

/** The SMS providers admins can switch between on the Messages page (never the console). */
export const SMS_PROVIDER_NAMES = ["osonsms", "twilio", "telnyx"] as const;
export type SmsProviderName = (typeof SMS_PROVIDER_NAMES)[number];

/** A switchable SMS provider: built when its settings are complete, else null with the names of those it lacks. */
export type SmsOption = { name: SmsProviderName; provider: SmsProvider | null; missing: string[] };

export interface Providers {
  /** SMS_PROVIDER's: the starting choice, and the fallback when the admins' choice isn't ready. */
  sms: SmsProvider;
  /** Every switchable SMS provider, in SMS_PROVIDER_NAMES order. */
  smsOptions?: SmsOption[];
  email: EmailProvider;
  push: PushProvider;
  /** The StroyBazaar bot (TELEGRAM_BOT_TOKEN); without it every Telegram send fails. */
  telegram: TelegramProvider;
}

// Sign-in codes and notices to a person's connected Telegram chat, through message-api's telegram channel.
import type { Language } from "@stroybazaar/db";
import { MessageNotSent } from "./message-api";
import type { CodeMeta } from "./sms";

/** `confidential`: the message carries a code, which message-api's log hides. Codes are; notices aren't. */
export type TelegramMeta = CodeMeta & { confidential: boolean };

export interface TelegramSender {
  send(chatId: string, message: string, meta: TelegramMeta): Promise<void>;
}

/**
 * Without message-api (local development with no MESSAGE_API_URL) there is no bot to send through: every Telegram
 * send fails, so codes go by SMS (the log) instead. Nothing here prints a code.
 */
export const noTelegramSender: TelegramSender = {
  async send() {
    throw new MessageNotSent("NOT_CONFIGURED", "Telegram codes need message-api (MESSAGE_API_URL).");
  },
};

/** The bot's message to a chat that no longer gets the account's codes, in the language it was connected in. */
export function disconnectedNotice(language: Language, maskedPhone: string): string {
  const texts: Record<Language, string> = {
    en: `StroyBazaar: sign-in codes for the account ${maskedPhone} no longer come to this chat.`,
    ru: `StroyBazaar: коды входа для аккаунта ${maskedPhone} больше не приходят в этот чат.`,
    tj: `StroyBazaar: рамзҳои вуруд барои ҳисоби ${maskedPhone} дигар ба ин чат намеоянд.`,
  };
  return texts[language];
}

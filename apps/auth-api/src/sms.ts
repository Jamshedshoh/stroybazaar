import type { MessagePurpose } from "@stroybazaar/shared";

/** What a code is for and whose it is: message-api's log groups costs by purpose and links the account. */
export interface CodeMeta {
  purpose: MessagePurpose;
  userId?: string;
}

/** What a code SMS became: message-api's message id when the provider sent its own code (Twilio Verify) instead of the text. */
export interface SmsSent {
  providerCodeId?: string;
}

export interface SmsSender {
  send(phone: string, message: string, meta: CodeMeta): Promise<SmsSent | void>;
  /** Whether `code` is the provider's code in message `providerCodeId`; throws (CodeNotChecked) when message-api can't tell. */
  check?(providerCodeId: string, code: string): Promise<boolean>;
}

/** Development sender: prints the message instead of sending it. message-api sends for real (message-api.ts). */
export const consoleSmsSender: SmsSender = {
  async send(phone, message) {
    console.log(`[sms] to ${phone}: ${message}`);
  },
};

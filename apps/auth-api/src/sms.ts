import type { MessagePurpose } from "@stroybazaar/shared";

/** What a code is for and whose it is: message-api's log groups costs by purpose and links the account. */
export interface CodeMeta {
  purpose: MessagePurpose;
  userId?: string;
}

export interface SmsSender {
  send(phone: string, message: string, meta: CodeMeta): Promise<void>;
}

/** Development sender: prints the message instead of sending it. message-api sends for real (message-api.ts). */
export const consoleSmsSender: SmsSender = {
  async send(phone, message) {
    console.log(`[sms] to ${phone}: ${message}`);
  },
};

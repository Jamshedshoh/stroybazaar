import type { CodeMeta } from "./sms";

export interface EmailSender {
  send(to: string, subject: string, text: string, meta: CodeMeta): Promise<void>;
}

/** Development sender: prints the email instead of sending it. message-api sends for real (message-api.ts). */
export const consoleEmailSender: EmailSender = {
  async send(to, subject, text) {
    console.log(`[email] to ${to}: ${subject} — ${text}`);
  },
};

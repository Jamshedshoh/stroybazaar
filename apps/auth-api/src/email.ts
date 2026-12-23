export interface EmailSender {
  send(to: string, subject: string, text: string): Promise<void>;
}

/** Development sender: prints the email instead of sending it. Replace with a real provider. */
export const consoleEmailSender: EmailSender = {
  async send(to, subject, text) {
    console.log(`[email] to ${to}: ${subject} — ${text}`);
  },
};

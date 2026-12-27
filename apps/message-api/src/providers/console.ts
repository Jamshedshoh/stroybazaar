import type { EmailProvider, PushProvider, SmsProvider } from "./types";

// Log-only providers: the default until a real one is set up. They print the whole message, codes included,
// as auth-api did before message-api: until OsonSMS and SMTP are on, the live site's codes are read here.

const logged = { providerMessageId: null, parts: 1 };

export const consoleSms: SmsProvider = {
  name: "console",
  serves: () => true,
  async send(m) {
    console.log(`[sms] to ${m.phone}: ${m.text}`);
    return logged;
  },
};

export const consoleEmail: EmailProvider = {
  name: "console",
  async send(m) {
    console.log(`[email] to ${m.to}: ${m.subject} — ${m.text}`);
    return logged;
  },
};

export const consolePush: PushProvider = {
  name: "console",
  async send(m) {
    console.log(`[push] to ${m.pushToken}: ${m.title} — ${m.text}`);
    return logged;
  },
};

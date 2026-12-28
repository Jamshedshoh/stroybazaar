// Sends an admin's reply the way its request came in: through the Telegram bot, or (website and app) as a push
// to the person's app, the thread on the website holding the reply itself.
import { prisma, type HelpRequest, type Language, type TelegramContact, type User } from "@stroybazaar/db";

/** The bot couldn't deliver a message. `blocked`: the person blocked the bot. */
export class TelegramUndelivered extends Error {
  constructor(
    reason: string,
    readonly blocked: boolean,
  ) {
    super(reason);
    this.name = "TelegramUndelivered";
  }
}

export interface TelegramSender {
  /** Throws TelegramUndelivered when Telegram refuses. */
  send(chatId: string, text: string): Promise<void>;
}

export type PushInput = { userId: string; app: "buyer" | "supplier"; title: string; text: string; data: Record<string, unknown> };

export interface PushSender {
  send(input: PushInput): Promise<void>;
}

export type Senders = { telegram: TelegramSender | null; push: PushSender | null };

const PUSH_TEXT: Record<Language, (n: number) => string> = {
  en: (n) => `Reply to your request #${n}`,
  ru: (n) => `Ответ на ваше обращение №${n}`,
  tj: (n) => `Ҷавоб ба дархости шумо №${n}`,
};

type Deliverable = HelpRequest & { telegramContact: TelegramContact | null; user: User | null };

/** Delivers an admin's reply. Returns why it didn't reach the person's Telegram, to keep on the message, or null. */
export async function deliverReply(request: Deliverable, text: string, senders: Senders): Promise<string | null> {
  if (request.source === "telegram") {
    const contact = request.telegramContact;
    if (!contact) return "The Telegram chat is no longer known.";
    if (!senders.telegram) return "The Telegram bot isn't set up (TELEGRAM_BOT_TOKEN).";
    try {
      await senders.telegram.send(contact.chatId, text);
      if (contact.blockedAt) await prisma.telegramContact.update({ where: { id: contact.id }, data: { blockedAt: null } });
      return null;
    } catch (error) {
      if (!(error instanceof TelegramUndelivered)) return "Telegram couldn't be reached.";
      if (error.blocked) await prisma.telegramContact.update({ where: { id: contact.id }, data: { blockedAt: new Date() } });
      return error.message;
    }
  }

  // Website and app requests: the reply is in the thread; the push only tells the app. A person without the
  // app (message-api's NO_DEVICES) reads it on the website.
  const user = request.user;
  if (!user) return null;
  if (!senders.push) {
    console.log(`[help] request #${request.number}: no push sent (MESSAGE_API_URL and MESSAGE_API_KEY are not set)`);
    return null;
  }
  try {
    await senders.push.send({
      userId: user.id,
      app: request.audience,
      title: "StroyBazaar",
      text: PUSH_TEXT[user.language](request.number),
      data: { type: "help_reply", requestId: request.id },
    });
  } catch (error) {
    console.log(`[help] request #${request.number}: push not sent (${error instanceof Error ? error.message : "error"})`);
  }
  return null;
}

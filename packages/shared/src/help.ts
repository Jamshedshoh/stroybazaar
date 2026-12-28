// The Help pages: FAQs admins write for buyers and for suppliers, and links to the Telegram community.

/** Who a set of FAQs is for: the buyer apps or the supplier apps. */
export const HELP_AUDIENCES = ["buyer", "supplier"] as const;
export type HelpAudience = (typeof HELP_AUDIENCES)[number];

/** Telegram's own links: a username (`https://t.me/name`) or an invite (`https://t.me/+hash`, `https://t.me/joinchat/hash`). */
export const TELEGRAM_LINK = /^https:\/\/t\.me\/[A-Za-z0-9_+\/-]+$/;

/** An answer's paragraphs: answers are plain text, with a blank line between paragraphs. */
export function paragraphs(text: string): string[] {
  return text
    .split(/\r?\n[ \t]*\r?\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

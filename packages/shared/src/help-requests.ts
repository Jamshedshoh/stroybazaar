// Help requests: what people send StroyBazaar from the Telegram bot, the websites and the apps (apps/help-api),
// answered on the admin site.

/** What a request is about. Telegram requests start as `other`. */
export const HELP_TOPICS = ["order", "account", "products", "other"] as const;
export type HelpTopic = (typeof HELP_TOPICS)[number];

/** `new`: nobody answered yet; `waiting`: for the person; "needs an answer" is `new` and `open`. */
export const HELP_REQUEST_STATUSES = ["new", "open", "waiting", "closed"] as const;
export type HelpRequestStatus = (typeof HELP_REQUEST_STATUSES)[number];

/** Where a request came in; replies go back the same way. */
export const HELP_REQUEST_SOURCES = ["telegram", "website", "app"] as const;
export type HelpRequestSource = (typeof HELP_REQUEST_SOURCES)[number];

/** The longest text of a request or a message (Telegram's own limit is 4096). */
export const HELP_TEXT_MAX = 4000;

/** New requests one account, or one Telegram chat, may open in any 24 hours. */
export const HELP_DAILY_NEW_LIMIT = 10;

/** "+992925550101" -> "+992 ••• 0101", for lists. */
export function maskPhone(phone: string): string {
  return `${phone.slice(0, 4)} ••• ${phone.slice(-4)}`;
}

/** A phone Telegram shared ("992925550101", sometimes with a plus or spaces) in E.164, or null. */
export function normalizeTelegramPhone(raw: string): string | null {
  if (/[^\d\s+()-]/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

/** The status after the person writes: a waiting or closed request opens again. */
export function statusAfterPersonMessage(status: HelpRequestStatus): HelpRequestStatus {
  return status === "waiting" || status === "closed" ? "open" : status;
}

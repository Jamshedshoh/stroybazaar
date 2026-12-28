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

/** An 8-character FNV-1a 32-bit hash, for stamps. */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * A short stamp of what a request page shows, so a check can tell whether the page needs rebuilding. Only the
 * shown fields count: never anything that changes just because the request was read.
 */
export function requestStamp(request: {
  status: string;
  assignee?: { id: string } | null;
  messages: { id: string; deliveryError?: string | null }[];
}): string {
  return fnv1a(
    JSON.stringify([request.status, request.assignee?.id ?? null, request.messages.map((m) => [m.id, m.deliveryError ?? null])]),
  );
}

/** A short stamp of what a request list shows: each request's status, last message, unread mark and assignee, and the counts. */
export function requestListStamp(
  items: { id: string; status: string; lastMessageAt: string; unread?: boolean; assignee?: { id: string } | null }[],
  counts?: Record<string, number>,
): string {
  return fnv1a(
    JSON.stringify([
      items.map((r) => [r.id, r.status, r.lastMessageAt, r.unread ?? null, r.assignee?.id ?? null]),
      counts ?? null,
    ]),
  );
}

/** The status after the person writes: a waiting or closed request opens again. */
export function statusAfterPersonMessage(status: HelpRequestStatus): HelpRequestStatus {
  return status === "waiting" || status === "closed" ? "open" : status;
}

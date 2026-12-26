/**
 * A list with its sponsored (pinned) items moved to the top, in pinned order and each once. Pinned items
 * the list doesn't have are dropped: a pinned product shows only where it would be listed anyway.
 */
export function pinFirst<T extends { id: string }>(items: T[], pinned: { bookingId: string; productId: string }[]): { item: T; bookingId: string | null }[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const top: { item: T; bookingId: string | null }[] = [];
  for (const pin of pinned) {
    const item = byId.get(pin.productId);
    if (item && !top.some((t) => t.item.id === item.id)) top.push({ item, bookingId: pin.bookingId });
  }
  const moved = new Set(top.map((t) => t.item.id));
  return [...top, ...items.filter((item) => !moved.has(item.id)).map((item) => ({ item, bookingId: null }))];
}

// URL is global in browsers and in Node; this package's TypeScript settings name neither runtime, so
// declare the part used here (module-scoped: it doesn't clash with the DOM or Node types elsewhere).
declare const URL: new (input: string, base: string) => { origin: string; pathname: string; search: string; hash: string };

const SELF = "https://self.invalid";

/**
 * Where a sponsored link may go: a path on this site, or home. The target is parsed the way a browser reads a
 * `Location` header (which drops tabs and newlines, and treats `\` like `/`), so `/\t/evil.example` and the
 * like can't leave the site; the result is percent-encoded, so it is always a valid header value.
 */
export function safeRedirectPath(to: string | null | undefined): string {
  if (!to) return "/";
  try {
    const url = new URL(to, SELF);
    return url.origin === SELF ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}

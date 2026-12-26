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

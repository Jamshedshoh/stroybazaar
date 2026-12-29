// The buyer app's quote request form: what its lines ask for, as the API takes it.

/** One line of the form, quantity as typed. `kind` says what the line is; other fields are leftovers. */
export type RfqDraftLine = { quantity: string } & (
  | { kind: "empty" }
  | { kind: "product"; product: { id: string } }
  | { kind: "custom"; name: string; unit: string; description: string }
);

export type RfqDraftItem =
  | { productId: string; quantity: number }
  | { name: string; unit: string; description?: string; quantity: number };

/** The items to send, or why it can't be sent: nothing chosen, or a chosen item missing something. */
export function rfqDraftItems(lines: RfqDraftLine[]): { ok: true; items: RfqDraftItem[] } | { ok: false; problem: "empty" | "incomplete" } {
  const items: RfqDraftItem[] = [];
  for (const line of lines) {
    if (line.kind === "empty") continue;
    const quantity = Number(line.quantity);
    if (!(quantity > 0)) return { ok: false, problem: "incomplete" };
    if (line.kind === "product") {
      items.push({ productId: line.product.id, quantity });
    } else {
      if (!line.name.trim() || !line.unit.trim()) return { ok: false, problem: "incomplete" };
      items.push({ name: line.name, unit: line.unit, description: line.description, quantity });
    }
  }
  return items.length ? { ok: true, items } : { ok: false, problem: "empty" };
}

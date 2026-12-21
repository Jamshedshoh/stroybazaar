import type { SupplierApi } from '@stroybazaar/api-client';
import { estimateUnitPrice, type PriceTiers } from '@stroybazaar/shared';
import { parseNumber } from './numbers';

export { parseNumber };

export type QuoteInput = { total: string; deliveryDays: string; note: string };

/** The quote form's text as an API request, or the first field that is wrong. */
export function toQuoteRequest(
  input: QuoteInput,
): { ok: true; body: SupplierApi['CreateQuoteRequest'] } | { ok: false; field: 'total' | 'deliveryDays' } {
  const total = parseNumber(input.total);
  if (!(total > 0)) return { ok: false, field: 'total' };
  const deliveryDays = parseNumber(input.deliveryDays);
  if (!Number.isInteger(deliveryDays) || deliveryDays < 0) return { ok: false, field: 'deliveryDays' };
  // Supplier-written text is stored as given, in whatever language they wrote it (as on the website).
  const note = input.note.trim();
  return { ok: true, body: { total, deliveryDays, note: { en: note, ru: note, tj: note } } };
}

/** What the request would cost at your own catalog prices, for the items you list (website's estimate). */
export function catalogEstimate(
  items: { productId: string; quantity: number }[],
  products: (PriceTiers & { id: string })[],
): number {
  const byId = new Map(products.map((product) => [product.id, product]));
  return items.reduce((sum, item) => {
    const product = byId.get(item.productId);
    return product ? sum + estimateUnitPrice(product, item.quantity) * item.quantity : sum;
  }, 0);
}

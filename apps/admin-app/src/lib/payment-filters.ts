import type { PaymentApi } from "@stroybazaar/api-client";

export type PaymentQuery = { status?: string; kind?: string; supplierId?: string; from?: string; to?: string; page?: string };

export const PAYMENT_STATUSES: PaymentApi["PaymentStatus"][] = ["waiting", "paid", "failed", "refund_due", "refunding", "refunded"];
export const PAYMENT_KINDS: PaymentApi["PaymentKind"][] = ["booking", "pass"];
const day = (value: string | undefined) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);

/** The list's filters from the address, for the page and for its CSV; anything unknown is left out. */
export const paymentFilters = (query: PaymentQuery) => ({
  status: PAYMENT_STATUSES.find((s) => s === query.status),
  kind: PAYMENT_KINDS.find((k) => k === query.kind),
  supplierId: query.supplierId || undefined,
  from: day(query.from),
  to: day(query.to),
});

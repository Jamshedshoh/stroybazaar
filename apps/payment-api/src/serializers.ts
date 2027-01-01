import type { Payment } from "@stroybazaar/db";
import type { PremiumFeature } from "@stroybazaar/server";

const REASONS = ["twice", "place_gone", "amount", "cancelled"] as const;
/** An admin's own words stay on the admin site. */
const reasonOf = (reason: string | null) => (reason === null ? null : (REASONS.find((known) => known === reason) ?? ("other" as const)));

export const paymentPayload = (p: Payment) => ({
  id: p.id,
  kind: p.kind,
  feature: p.feature as PremiumFeature | null,
  bookingId: p.bookingId,
  amount: p.amount.toNumber(),
  method: p.method,
  status: p.status,
  refundAmount: p.refundAmount?.toNumber() ?? null,
  refundReason: reasonOf(p.refundReason),
  createdAt: p.createdAt.toISOString(),
  paidAt: p.paidAt?.toISOString() ?? null,
  refundedAt: p.refundedAt?.toISOString() ?? null,
});

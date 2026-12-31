import type { Payment } from "@stroybazaar/db";
import type { PremiumFeature } from "@stroybazaar/server";

export const paymentPayload = (p: Payment) => ({
  id: p.id,
  kind: p.kind,
  feature: p.feature as PremiumFeature | null,
  bookingId: p.bookingId,
  amount: p.amount.toNumber(),
  method: p.method,
  status: p.status,
  refundAmount: p.refundAmount?.toNumber() ?? null,
  createdAt: p.createdAt.toISOString(),
  paidAt: p.paidAt?.toISOString() ?? null,
  refundedAt: p.refundedAt?.toISOString() ?? null,
});

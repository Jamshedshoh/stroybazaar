// What suppliers pay StroyBazaar for, and what a payment switches on: an ad booking or a pass to a premium feature. Used by
// payment-api (which alone talks to Alif), supplier-api, admin-api and agent-api, so none of them needs payment-api running.
//
// Lock order in every transaction: lockPayments (the supplier's), then lockSpot, then rows. Read again after locking.
import { Prisma, prisma, type Booking, type PassSource, type PayMethod, type Payment } from "@stroybazaar/db";
import { addDays, daysInclusive, tajikToday } from "@stroybazaar/shared";
import { dayOf } from "./campaigns";
import { lockSpot, placesTaken } from "./spots";

type Tx = Prisma.TransactionClient;

export const PREMIUM_FEATURES = ["assistant"] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];
/** What one payment for a premium feature buys. */
export const PASS_DAYS = 30;
/** How long an unpaid booking holds its places. */
export const PAY_MINUTES = 30;
export const PAY_METHODS = ["korti_milli", "wallet", "visa", "mastercard"] as const satisfies readonly PayMethod[];
/** What Alif can send back by itself, and only in full. Every other refund is sent by an admin. */
export const REFUNDABLE_METHODS: readonly PayMethod[] = ["korti_milli", "wallet"];

const DAY_MS = 24 * 60 * 60 * 1000;

// Settings ------------------------------------------------------------------------------------------

export type PremiumPriceValue = { feature: PremiumFeature; price: number; on: boolean };
export type PaymentSettingsValues = {
  adsOn: boolean;
  premiumOn: boolean;
  cardsOn: boolean;
  trialDays: number;
  passUsd: number;
  /** One for every premium feature; 0 until an admin sets it. */
  prices: PremiumPriceValue[];
  updatedAt: Date | null;
  updatedById: string | null;
};

export async function loadPaymentSettings(db: Tx = prisma): Promise<PaymentSettingsValues> {
  const [row, prices] = await Promise.all([db.paymentSettings.findUnique({ where: { id: 1 } }), db.premiumPrice.findMany()]);
  return {
    adsOn: row?.adsOn ?? false,
    premiumOn: row?.premiumOn ?? false,
    cardsOn: row?.cardsOn ?? false,
    trialDays: row?.trialDays ?? 30,
    passUsd: row ? row.passUsd.toNumber() : 5,
    prices: PREMIUM_FEATURES.map((feature) => {
      const price = prices.find((p) => p.feature === feature);
      return { feature, price: price?.price.toNumber() ?? 0, on: price?.on ?? true };
    }),
    updatedAt: row?.updatedAt ?? null,
    updatedById: row?.updatedById ?? null,
  };
}

/** One at a time for a supplier's payments and passes, until the transaction ends. Spots use key 2, campaigns the one-key form. */
export async function lockPayments(tx: Tx, supplierId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(3, hashtext(${supplierId}))`;
}

// Premium features ----------------------------------------------------------------------------------

export type PremiumState = "open" | "trial_ready" | "trial" | "pass" | "none";
export type PremiumAccess = {
  /** `open`: nothing to pay for. `trial_ready`: the free days start with the first use. `none`: a pass is needed. */
  state: PremiumState;
  /** Paid for or given, now or right after the trial. */
  hasPass: boolean;
  /** When the current trial or pass began. */
  startsAt: Date | null;
  /** When the last of the trials and passes that follow each other ends. */
  endsAt: Date | null;
};

export async function premiumAccess(supplierId: string, feature: PremiumFeature, db: Tx = prisma, now = new Date()): Promise<PremiumAccess> {
  const nothing = { hasPass: false, startsAt: null, endsAt: null };
  const settings = await loadPaymentSettings(db);
  const open = !settings.premiumOn || !settings.prices.find((p) => p.feature === feature)?.on;

  const passes = await db.premiumPass.findMany({ where: { supplierId, feature }, orderBy: { startsAt: "asc" } });
  const current = passes.find((p) => p.startsAt <= now && p.endsAt > now);
  if (!current && open) return { state: "open", ...nothing };
  if (!current) {
    const trialUsed = passes.some((p) => p.source === "trial");
    return { state: !trialUsed && settings.trialDays > 0 ? "trial_ready" : "none", ...nothing };
  }
  const ahead = passes.filter((p) => p.endsAt > now);
  return {
    // A pass goes on after premium is switched off: it keeps its supplier from sharing everyone's limit.
    state: open ? "open" : current.source === "trial" ? "trial" : "pass",
    hasPass: ahead.some((p) => p.source !== "trial"),
    startsAt: current.startsAt,
    endsAt: ahead.reduce((end, p) => (p.endsAt > end ? p.endsAt : end), current.endsAt),
  };
}

/** Adds days of a feature: from now, or from the end of what the supplier already has. Hold lockPayments. */
export async function addPass(
  tx: Tx,
  pass: { supplierId: string; feature: PremiumFeature; source: PassSource; days: number; paymentId?: string; givenById?: string },
  now = new Date(),
) {
  const { days, ...data } = pass;
  const last = await tx.premiumPass.findFirst({ where: { supplierId: pass.supplierId, feature: pass.feature, endsAt: { gt: now } }, orderBy: { endsAt: "desc" } });
  const startsAt = last?.endsAt ?? now;
  return tx.premiumPass.create({ data: { ...data, startsAt, endsAt: new Date(startsAt.getTime() + days * DAY_MS) } });
}

/** Starts the supplier's free days, once. Does nothing when there is no trial to start. */
export async function startTrial(supplierId: string, feature: PremiumFeature): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await lockPayments(tx, supplierId);
    if ((await premiumAccess(supplierId, feature, tx)).state !== "trial_ready") return;
    const { trialDays } = await loadPaymentSettings(tx);
    await addPass(tx, { supplierId, feature, source: "trial", days: trialDays });
  });
}

/** Ends a pass now, when its money went back. The ones after it move earlier, so the supplier loses none of their days. Hold lockPayments. */
export async function endPass(tx: Tx, passId: string, now = new Date()): Promise<void> {
  const pass = await tx.premiumPass.findUniqueOrThrow({ where: { id: passId } });
  if (pass.endsAt <= now) return;
  const from = pass.startsAt > now ? pass.startsAt : now;
  const takenOff = pass.endsAt.getTime() - from.getTime();
  await tx.premiumPass.update({ where: { id: pass.id }, data: { startsAt: pass.startsAt > now ? now : pass.startsAt, endsAt: now } });
  const later = await tx.premiumPass.findMany({ where: { supplierId: pass.supplierId, feature: pass.feature, id: { not: pass.id }, startsAt: { gte: pass.endsAt } } });
  for (const p of later) {
    await tx.premiumPass.update({
      where: { id: p.id },
      data: { startsAt: new Date(p.startsAt.getTime() - takenOff), endsAt: new Date(p.endsAt.getTime() - takenOff) },
    });
  }
}

// Ads -----------------------------------------------------------------------------------------------

/** Frees the places of the spot's bookings that weren't paid in time. Hold lockSpot. Returns how many there were. */
export async function releaseUnpaid(tx: Tx, spotId: string, now = new Date()): Promise<number> {
  const late = await tx.booking.findMany({ where: { spotId, status: "waiting", payBy: { lt: now } }, select: { id: true } });
  if (!late.length) return 0;
  const ids = late.map((b) => b.id);
  await tx.booking.updateMany({ where: { id: { in: ids } }, data: { status: "unpaid" } });
  await tx.spotPlace.deleteMany({ where: { bookingId: { in: ids } } });
  return ids.length;
}

/**
 * The booking's money arrived. A booking that ran out of time gets its places back if all of them are still free;
 * otherwise why the money goes back. Hold lockPayments.
 */
export async function bookPaid(tx: Tx, bookingId: string): Promise<"booked" | "place_gone" | "cancelled" | "twice"> {
  const found = await tx.booking.findUnique({ where: { id: bookingId }, select: { spotId: true } });
  if (!found) return "cancelled";
  await lockSpot(tx, found.spotId);
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { cities: true, spot: true } });
  const from = dayOf(booking.startsOn);
  const to = dayOf(booking.endsOn);
  if (booking.status === "unpaid") {
    // One that has begun meanwhile would give the supplier fewer days than they paid for.
    if (from <= tajikToday() || !booking.spot.active) return "place_gone";
    const cities = booking.cities.map((c) => c.city);
    const days: Date[] = [];
    for (let day = booking.startsOn; day <= booking.endsOn; day = new Date(day.getTime() + DAY_MS)) days.push(day);
    const [taken, own] = await Promise.all([
      placesTaken(booking.spotId, cities, from, to, tx),
      tx.spotPlace.count({ where: { spotId: booking.spotId, supplierId: booking.supplierId, city: { in: cities }, day: { gte: booking.startsOn, lte: booking.endsOn } } }),
    ]);
    if (own || [...taken.values()].some((n) => n >= booking.spot.places)) return "place_gone";
    await tx.spotPlace.createMany({ data: cities.flatMap((city) => days.map((day) => ({ spotId: booking.spotId, city, day, supplierId: booking.supplierId, bookingId }))) });
  } else if (booking.status !== "waiting") {
    return booking.status === "booked" ? "twice" : "cancelled";
  }
  await tx.booking.update({ where: { id: bookingId }, data: { status: "booked" } });
  return "booked";
}

// Refunds -------------------------------------------------------------------------------------------

export async function addPaymentEvent(tx: Tx, paymentId: string, kind: string, more: { note?: string | null; actorId?: string | null } = {}): Promise<void> {
  await tx.paymentEvent.create({ data: { paymentId, kind, note: more.note ?? null, actorId: more.actorId ?? null } });
}

/** Marks a payment's money to go back: through Alif when that is possible, else on the admins' list. Hold lockPayments. */
export async function refundPayment(
  tx: Tx,
  payment: Pick<Payment, "id" | "amount" | "method">,
  { amount, reason, actorId, byHand }: { amount: Prisma.Decimal; reason: string; actorId?: string; byHand?: boolean },
): Promise<void> {
  const refundByHand = byHand || !amount.eq(payment.amount) || !REFUNDABLE_METHODS.includes(payment.method);
  await tx.payment.update({
    where: { id: payment.id },
    data: { status: "refund_due", refundAmount: amount, refundReason: reason, refundByHand, nextCheckAt: refundByHand ? null : new Date() },
  });
  await addPaymentEvent(tx, payment.id, "refund_due", { note: `${amount.toFixed(2)} ${reason}`, actorId });
}

/** What a supplier gets back when a paid booking ends now: all before it starts, then the share of its days after today. */
export function bookingRefund(b: Pick<Booking, "startsOn" | "endsOn">, paid: Pick<Payment, "amount">, today: string): Prisma.Decimal {
  const [from, to] = [dayOf(b.startsOn), dayOf(b.endsOn)];
  if (from > today) return paid.amount;
  if (to <= today) return new Prisma.Decimal(0);
  return paid.amount.mul(daysInclusive(addDays(today, 1), to)).div(daysInclusive(from, to)).toDecimalPlaces(2);
}

/** Sends back what a cancelled booking's payment is still worth, if it was paid. Hold lockPayments from before the booking was changed. */
export async function refundBooking(tx: Tx, booking: Pick<Booking, "id" | "startsOn" | "endsOn">, actorId: string, today: string): Promise<void> {
  const paid = await tx.payment.findFirst({ where: { bookingId: booking.id, status: "paid" } });
  if (!paid) return;
  const amount = bookingRefund(booking, paid, today);
  if (amount.gt(0)) await refundPayment(tx, paid, { amount, reason: "cancelled", actorId });
}

// The assistant's limit on a pass -------------------------------------------------------------------

/** Whether what the supplier used on the pass they are on now reached the admins' limit for one pass: each 30 days of a longer one has its own. */
export async function passLimitReached(supplierId: string, access: PremiumAccess, passUsd: number, db: Tx = prisma): Promise<boolean> {
  if (!access.hasPass || !access.startsAt) return false;
  const begun = Math.floor((Date.now() - access.startsAt.getTime()) / (PASS_DAYS * DAY_MS));
  const since = new Date(access.startsAt.getTime() + begun * PASS_DAYS * DAY_MS);
  const { _sum } = await db.assistantUsage.aggregate({ where: { supplierId, onPass: true, createdAt: { gte: since } }, _sum: { costUsd: true } });
  return Number(_sum.costUsd ?? 0) >= passUsd;
}

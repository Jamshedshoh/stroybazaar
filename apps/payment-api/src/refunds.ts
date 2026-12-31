import { Prisma, prisma, type Payment } from "@stroybazaar/db";
import { addPaymentEvent, conflict, dateOf, endPass, lockPayments, lockSpot, notFound, refundPayment, tajikToday, unprocessable } from "@stroybazaar/server";
import { AlifRefused, type AlifStatus, type Gateway } from "./alif";
import { alifUnreachable, nextCheck } from "./payments";

type Tx = Prisma.TransactionClient;
/** How long Alif's status may stay `ok` after we asked for a refund, before an admin sends it. */
const PATIENCE_MS = 60 * 60_000;

/** Runs `work` with the supplier's payments locked and the payment read again. */
export async function withPayment<T>(paymentId: string, work: (tx: Tx, payment: Payment) => Promise<T>): Promise<T> {
  const found = await prisma.payment.findUnique({ where: { id: paymentId }, select: { supplierId: true } });
  if (!found) throw notFound("Payment");
  return prisma.$transaction(
    async (tx) => {
      await lockPayments(tx, found.supplierId);
      return work(tx, await tx.payment.findUniqueOrThrow({ where: { id: paymentId } }));
    },
    { timeout: 15_000 },
  );
}

const byHand = async (tx: Tx, payment: Payment, note: string) => {
  await tx.payment.update({ where: { id: payment.id }, data: { status: "refund_due", refundByHand: true, nextCheckAt: null } });
  await addPaymentEvent(tx, payment.id, "by_hand", { note });
};

/** Takes back what the payment bought. */
async function takeBack(tx: Tx, payment: Payment, now: Date) {
  if (payment.kind === "pass") {
    const pass = await tx.premiumPass.findUnique({ where: { paymentId: payment.id } });
    if (pass) await endPass(tx, pass.id, now);
    return;
  }
  const booking = payment.bookingId ? await tx.booking.findUnique({ where: { id: payment.bookingId } }) : null;
  if (!booking) return;
  await lockSpot(tx, booking.spotId);
  const { count } = await tx.booking.updateMany({ where: { id: booking.id, status: "booked", endsOn: { gte: dateOf(tajikToday(now)) } }, data: { status: "cancelled", cancelledAt: now } });
  if (count) await tx.spotPlace.deleteMany({ where: { bookingId: booking.id, day: { gte: dateOf(tajikToday(now)) } } });
}

/** Alif sent the money back: because we asked, or by itself. Hold lockPayments. */
export async function settleReturned(tx: Tx, payment: Payment, now: Date): Promise<void> {
  if (payment.status === "refunded") return;
  if (payment.status === "paid") await takeBack(tx, payment, now);
  await tx.payment.update({ where: { id: payment.id }, data: { status: "refunded", refundAmount: payment.amount, refundByHand: false, refundedAt: now, nextCheckAt: null } });
  await addPaymentEvent(tx, payment.id, "refunded", { note: "Alif" });
}

/** Alif hasn't sent it back yet, though we asked. */
export async function waitForRefund(tx: Tx, payment: Payment, now: Date): Promise<void> {
  if (payment.refundAskedAt && now.getTime() - payment.refundAskedAt.getTime() > PATIENCE_MS) await byHand(tx, payment, "Alif didn't send it back within an hour");
}

/**
 * Asks Alif for one refund. The payment is marked first, so a crash or a second worker never asks twice: from then on only
 * Alif's status says what happened.
 */
export async function askRefund(gateway: Gateway, paymentId: string, now = new Date()): Promise<void> {
  const payment = await withPayment(paymentId, async (tx, p) => {
    if (p.status !== "refund_due" || p.refundByHand) return null;
    if (!p.transactionId) return void (await byHand(tx, p, "Alif gave no number for it")), null;
    await tx.payment.update({ where: { id: p.id }, data: { status: "refunding", refundAskedAt: now, nextCheckAt: nextCheck(now, now) } });
    await addPaymentEvent(tx, p.id, "refunding");
    return p;
  });
  if (!payment) return;
  try {
    await gateway.cancel({ transactionId: payment.transactionId!, amount: payment.amount.toFixed(2) });
  } catch (error) {
    console.error(`[payment] ${paymentId} refund: ${error instanceof Error ? error.message : "error"}`);
    if (!(error instanceof AlifRefused)) return;
    await withPayment(paymentId, async (tx, p) => {
      if (p.status === "refunding") await byHand(tx, p, "Alif refused");
    });
  }
}

const wrongState = () => conflict("WRONG_STATE", "The payment has changed meanwhile. Reload the page.");

/** An admin gives money back, wholly or in part. */
export async function refundByAdmin(paymentId: string, input: { amount: number; reason: string }, actorId: string): Promise<void> {
  await withPayment(paymentId, async (tx, payment) => {
    if (payment.status !== "paid") throw wrongState();
    const amount = new Prisma.Decimal(input.amount);
    if (amount.gt(payment.amount)) throw unprocessable("TOO_MUCH", "That is more than was paid.");
    if (payment.kind === "pass" && amount.eq(payment.amount)) await takeBack(tx, payment, new Date());
    await refundPayment(tx, payment, { amount, reason: input.reason, actorId });
  });
}

/** An admin sent a refund themselves. Alif is asked first: a refund it refused, or was slow with, may have arrived after all. */
export async function refundedByHand(gateway: Gateway | null, paymentId: string, reference: string, actorId: string): Promise<void> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw notFound("Payment");
  if (payment.status !== "refund_due" || !payment.refundByHand) throw wrongState();
  let alif: AlifStatus | null = null;
  if (gateway) {
    alif = await gateway.status(payment.orderNo).catch(() => {
      throw alifUnreachable();
    });
  }
  if (alif?.status === "canceled") {
    await withPayment(paymentId, (tx, p) => settleReturned(tx, p, new Date()));
    throw conflict("ALREADY_REFUNDED", "Alif has already sent this money back. Don't send it again.");
  }
  try {
    await withPayment(paymentId, async (tx, p) => {
      if (p.status !== "refund_due" || !p.refundByHand) throw wrongState();
      await tx.payment.update({ where: { id: p.id }, data: { status: "refunded", refundReference: reference, refundedById: actorId, refundedAt: new Date() } });
      await addPaymentEvent(tx, p.id, "refunded", { note: reference, actorId });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw conflict("REFERENCE_USED", "This transfer number is already on another refund.");
    throw error;
  }
}

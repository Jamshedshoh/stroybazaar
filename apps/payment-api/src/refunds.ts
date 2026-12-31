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

/** On the admins' list. Alif goes on being asked about one it was told to send: it may still arrive. */
const byHand = async (tx: Tx, payment: Payment, note: string) => {
  const nextCheckAt = payment.refundAskedAt && nextCheck(payment.refundAskedAt);
  await tx.payment.update({ where: { id: payment.id }, data: { status: "refund_due", refundByHand: true, nextCheckAt } });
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

/** Notes, once, that both Alif and an admin sent the money: the payer has it twice. False when that was known. */
async function twiceBack(tx: Tx, paymentId: string, event: { note: string; actorId?: string }): Promise<boolean> {
  if (await tx.paymentEvent.count({ where: { paymentId, kind: "twice_back" } })) return false;
  await addPaymentEvent(tx, paymentId, "twice_back", event);
  return true;
}

/** Alif sent the money back: because we asked, or by itself. Hold lockPayments. */
export async function settleReturned(tx: Tx, payment: Payment, now: Date): Promise<void> {
  if (payment.status === "refunded") {
    if (payment.refundReference) await twiceBack(tx, payment.id, { note: "Alif" });
    return;
  }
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
    if (payment.bookingId && amount.lt(payment.amount)) {
      // Cancelling returns what the ad is still worth, and one payment goes back once.
      const running = await tx.booking.count({ where: { id: payment.bookingId, status: "booked", endsOn: { gte: dateOf(tajikToday()) } } });
      if (running) throw conflict("AD_RUNNING", "This ad isn't over. Cancel its booking, return everything, or wait until it is over.");
    }
    if (payment.kind === "pass" && amount.eq(payment.amount)) await takeBack(tx, payment, new Date());
    await refundPayment(tx, payment, { amount, reason: input.reason, actorId });
  });
}

const statusAt = async (gateway: Gateway | null, orderNo: string): Promise<AlifStatus | null> => {
  if (!gateway) return null;
  return gateway.status(orderNo).catch(() => {
    throw alifUnreachable();
  });
};

/** An admin is about to send a refund: Alif is asked first, as one it refused or was slow with may have arrived after all. */
export async function startByHand(gateway: Gateway | null, paymentId: string, actorId: string): Promise<void> {
  const found = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!found) throw notFound("Payment");
  if (found.status !== "refund_due" || !found.refundByHand) throw wrongState();
  const alif = await statusAt(gateway, found.orderNo);
  const arrived = await withPayment(paymentId, async (tx, p) => {
    if (alif?.status === "canceled") return settleReturned(tx, p, new Date()).then(() => true);
    if (p.status !== "refund_due" || !p.refundByHand) throw wrongState();
    if (p.sendingAt) throw conflict("ALREADY_SENDING", "Another admin has said they are sending this money.");
    await tx.payment.update({ where: { id: p.id }, data: { sendingAt: new Date(), sendingById: actorId } });
    await addPaymentEvent(tx, p.id, "sending", { actorId });
    return false;
  });
  if (arrived) throw conflict("ALREADY_REFUNDED", "Alif has already sent this money back. Don't send it again.");
}

/** An admin sent a refund themselves. When Alif sent it too, the transfer number is kept in the payment's history. */
export async function refundedByHand(gateway: Gateway | null, paymentId: string, reference: string, actorId: string): Promise<void> {
  const found = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!found) throw notFound("Payment");
  if (!found.sendingAt || found.refundReference) throw wrongState();
  const alif = found.status === "refunded" ? null : await statusAt(gateway, found.orderNo);
  try {
    const twice = await withPayment(paymentId, async (tx, p) => {
      if (p.refundReference) throw wrongState();
      if (alif?.status === "canceled") await settleReturned(tx, p, new Date());
      if (alif?.status === "canceled" || p.status === "refunded") {
        if (!(await twiceBack(tx, p.id, { note: reference, actorId }))) throw wrongState();
        return true;
      }
      if (p.status !== "refund_due" || !p.refundByHand) throw wrongState();
      await tx.payment.update({ where: { id: p.id }, data: { status: "refunded", refundReference: reference, refundedById: actorId, refundedAt: new Date(), nextCheckAt: null } });
      await addPaymentEvent(tx, p.id, "refunded", { note: reference, actorId });
      return false;
    });
    if (twice) throw conflict("REFUNDED_TWICE", "Alif sent this money back too, so the payer has it twice. Ask them to return one. Your transfer number is in the payment's history.");
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") throw conflict("REFERENCE_USED", "This transfer number is already on another refund.");
    throw error;
  }
}

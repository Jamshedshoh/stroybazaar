import { randomUUID } from "node:crypto";
import { Prisma, prisma, type Payment, type PayMethod } from "@stroybazaar/db";
import {
  addPass,
  addPaymentEvent,
  ApiError,
  bookPaid,
  conflict,
  loadPaymentSettings,
  lockPayments,
  notFound,
  PASS_DAYS,
  PAY_METHODS,
  PAY_MINUTES,
  refundPayment,
  unprocessable,
  type PremiumFeature,
} from "@stroybazaar/server";
import { AlifRefused, AlifUnreachable, type AlifStatus, type Gateway } from "./alif";
import { settleReturned, waitForRefund } from "./refunds";

type Tx = Prisma.TransactionClient;
const MINUTE = 60_000;
export const DAY_MS = 24 * 60 * MINUTE;

export const notSetUp = () => new ApiError(503, "PAYMENTS_NOT_SET_UP", "Online payment isn't set up yet.");
export const alifUnreachable = () => new ApiError(502, "ALIF_UNREACHABLE", "Alif isn't answering right now. Try again in a few minutes.");
const switchedOff = () => conflict("SWITCHED_OFF", "This isn't paid for online now.");

/** The ways to pay admins allow. */
export const methodsOf = ({ cardsOn }: { cardsOn: boolean }): PayMethod[] => PAY_METHODS.filter((m) => cardsOn || (m !== "visa" && m !== "mastercard"));

/** When to ask Alif again: each minute while the person is probably paying, then each quarter of an hour. */
export const nextCheck = (createdAt: Date, now = new Date()) => new Date(now.getTime() + (now.getTime() - createdAt.getTime() < PAY_MINUTES * MINUTE ? 1 : 15) * MINUTE);

export type NewPayment = { supplierId: string; userId: string; method: PayMethod; returnUrl: (paymentId: string) => string } & (
  | { kind: "booking"; bookingId: string }
  | { kind: "pass"; feature: PremiumFeature }
);

/** Whether a premium feature is on for anyone at all: nobody may buy what admins have switched off. */
export async function works(feature: PremiumFeature, db: Tx | typeof prisma = prisma): Promise<boolean> {
  return feature !== "assistant" || ((await db.assistantSettings.findUnique({ where: { id: 1 }, select: { enabled: true } }))?.enabled ?? true);
}

/** What it is for and what it costs, both from the database; or why it can't be paid. */
async function priceOf(tx: Tx, input: NewPayment, settings: Awaited<ReturnType<typeof loadPaymentSettings>>): Promise<{ amount: Prisma.Decimal; info: string }> {
  if (input.kind === "pass") {
    const price = settings.prices.find((p) => p.feature === input.feature);
    if (!settings.premiumOn || !price?.on || price.price <= 0 || !(await works(input.feature, tx))) throw switchedOff();
    return { amount: new Prisma.Decimal(price.price), info: `StroyBazaar: ${input.feature}, ${PASS_DAYS} days` };
  }
  const booking = await tx.booking.findFirst({ where: { id: input.bookingId, supplierId: input.supplierId } });
  if (!booking) throw notFound("Booking");
  if (booking.status === "booked") throw conflict("ALREADY_PAID", "This booking needs no payment.");
  if (booking.status !== "waiting" || !booking.payBy || booking.payBy < new Date()) throw conflict("TOO_LATE", "The time to pay for this booking is over. Book the spot again.");
  if (!settings.adsOn) throw switchedOff();
  return { amount: booking.price, info: `StroyBazaar: ad ${booking.id}` };
}

/** Tries for the same thing share a group until one of them is paid. */
async function groupFor(tx: Tx, input: NewPayment): Promise<string> {
  const last = await tx.payment.findFirst({
    where: {
      supplierId: input.supplierId,
      status: { in: ["waiting", "failed"] },
      createdAt: { gt: new Date(Date.now() - DAY_MS) },
      ...(input.kind === "booking" ? { bookingId: input.bookingId } : { kind: "pass", feature: input.feature }),
    },
    orderBy: { createdAt: "desc" },
  });
  if (!last || (await tx.payment.count({ where: { groupId: last.groupId, paidAt: { not: null } } }))) return randomUUID();
  return last.groupId;
}

export async function openPayment(gateway: Gateway | null, input: NewPayment): Promise<{ payment: Payment; url: string }> {
  if (!gateway) throw notSetUp();
  const settings = await loadPaymentSettings();
  if (!methodsOf(settings).includes(input.method)) throw unprocessable("BAD_METHOD", "This way to pay isn't offered.");

  const { payment, info } = await prisma.$transaction(async (tx) => {
    await lockPayments(tx, input.supplierId);
    const { amount, info } = await priceOf(tx, input, settings);
    const created = await tx.payment.create({
      data: {
        orderNo: `SB-${randomUUID()}`,
        kind: input.kind,
        supplierId: input.supplierId,
        userId: input.userId,
        ...(input.kind === "booking" ? { bookingId: input.bookingId } : { feature: input.feature }),
        groupId: await groupFor(tx, input),
        amount,
        method: input.method,
        nextCheckAt: nextCheck(new Date()),
        events: { create: { kind: "opened", actorId: input.userId } },
      },
    });
    return { payment: created, info };
  });

  try {
    const { url } = await gateway.open({ orderNo: payment.orderNo, amount: payment.amount.toFixed(2), method: payment.method, returnUrl: input.returnUrl(payment.id), info });
    return { payment, url };
  } catch (error) {
    if (!(error instanceof AlifRefused || error instanceof AlifUnreachable)) throw error;
    console.error(`[payment] ${payment.id} not opened: ${error.message}`);
    // Nobody saw a page, so nobody can pay it.
    await prisma.payment.updateMany({ where: { id: payment.id, status: "waiting" }, data: { status: "failed", failedAt: new Date(), nextCheckAt: null } });
    throw alifUnreachable();
  }
}

/** Another try for the same thing was paid and counted. */
const paidAlready = async (tx: Tx, payment: Payment) => (await tx.payment.count({ where: { groupId: payment.groupId, id: { not: payment.id }, status: "paid" } })) > 0;

/** Records what Alif says about a payment, and switches on what it paid for, or sends it back. Hold lockPayments and pass a fresh row. */
export async function settle(tx: Tx, payment: Payment, alif: AlifStatus | null, now = new Date()): Promise<void> {
  if (alif?.status === "canceled") return settleReturned(tx, payment, now);
  if (payment.status === "refunding") return waitForRefund(tx, payment, now);
  if (payment.status !== "waiting" && payment.status !== "failed") return;

  if (alif?.status === "ok") {
    const paid = await tx.payment.update({ where: { id: payment.id }, data: { status: "paid", paidAt: now, failedAt: null, transactionId: alif.transactionId, nextCheckAt: null } });
    await addPaymentEvent(tx, payment.id, "paid", { note: alif.transactionId });
    if (alif.amount !== null && !paid.amount.eq(alif.amount)) return refundPayment(tx, paid, { amount: new Prisma.Decimal(alif.amount), reason: "amount", byHand: true });
    if (await paidAlready(tx, paid)) return refundPayment(tx, paid, { amount: paid.amount, reason: "twice" });
    if (paid.kind === "pass") {
      await addPass(tx, { supplierId: paid.supplierId, feature: paid.feature as PremiumFeature, source: "paid", days: PASS_DAYS, paymentId: paid.id }, now);
    } else {
      const outcome = paid.bookingId ? await bookPaid(tx, paid.bookingId) : "cancelled";
      if (outcome !== "booked") await refundPayment(tx, paid, { amount: paid.amount, reason: outcome });
    }
    return;
  }

  if (payment.status !== "waiting") return;
  const over = now.getTime() - payment.createdAt.getTime() > DAY_MS;
  if (alif?.status === "failed" || over) {
    await tx.payment.update({ where: { id: payment.id }, data: { status: "failed", failedAt: now, nextCheckAt: null } });
    await addPaymentEvent(tx, payment.id, "failed", { note: alif?.status === "failed" ? "declined" : "not paid in a day" });
  }
}

/** Asks Alif about a payment and records the answer. Throws when Alif doesn't answer. */
export async function checkPayment(gateway: Gateway, paymentId: string, now = new Date()): Promise<void> {
  const { orderNo, supplierId } = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  const alif = await gateway.status(orderNo);
  await prisma.$transaction(
    async (tx) => {
      await lockPayments(tx, supplierId);
      await settle(tx, await tx.payment.findUniqueOrThrow({ where: { id: paymentId } }), alif, now);
    },
    { timeout: 15_000 },
  );
}

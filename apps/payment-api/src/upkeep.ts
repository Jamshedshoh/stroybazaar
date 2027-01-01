import { prisma } from "@stroybazaar/db";
import { lockSpot, releaseUnpaid } from "@stroybazaar/server";
import type { Gateway } from "./alif";
import { checkPayment, nextCheck } from "./payments";
import { askRefund } from "./refunds";

/** Payments asked about in one round. */
const BATCH = 20;

/**
 * Takes the payments whose time has come, moving their next time first: another worker, or a crash, never asks twice at once.
 * A refund on the by-hand list that Alif was asked for is among them: it may still arrive.
 */
async function claimDue(now: Date): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; since: Date }[]>`
      SELECT "id", CASE WHEN "status" = 'waiting' THEN "createdAt" ELSE "refundAskedAt" END AS "since" FROM "Payment"
      WHERE ("status" IN ('waiting', 'refunding') OR ("status" = 'refund_due' AND "refundByHand" AND "refundAskedAt" IS NOT NULL)) AND "nextCheckAt" <= ${now.toISOString()}::timestamp
      ORDER BY "nextCheckAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`;
    for (const { id, since } of rows) await tx.payment.update({ where: { id }, data: { nextCheckAt: nextCheck(since, now) } });
    return rows.map((row) => row.id);
  });
}

/** Asks Alif about the payments nobody told us about. */
export async function checkDue(gateway: Gateway, now = new Date()): Promise<void> {
  await Promise.all(
    (await claimDue(now)).map((id) =>
      checkPayment(gateway, id, now).catch((error: unknown) => console.error(`[payment] ${id} not checked: ${error instanceof Error ? error.message : "error"}`)),
    ),
  );
}

/** Asks Alif for the refunds that are due. */
export async function askRefunds(gateway: Gateway, now = new Date()): Promise<void> {
  const due = await prisma.payment.findMany({ where: { status: "refund_due", refundByHand: false }, orderBy: { updatedAt: "asc" }, take: BATCH, select: { id: true } });
  await Promise.all(due.map(({ id }) => askRefund(gateway, id, now).catch((error: unknown) => console.error(`[payment] ${id} refund: ${error instanceof Error ? error.message : "error"}`))));
}

/** Gives up the places of ads that weren't paid in time. */
export async function releaseOverdue(now = new Date()): Promise<void> {
  const spots = await prisma.booking.findMany({ where: { status: "waiting", payBy: { lt: now } }, distinct: ["spotId"], select: { spotId: true } });
  for (const { spotId } of spots) {
    await prisma.$transaction(async (tx) => {
      await lockSpot(tx, spotId);
      await releaseUnpaid(tx, spotId, now);
    });
  }
}

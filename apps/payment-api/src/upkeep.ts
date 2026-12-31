import { prisma } from "@stroybazaar/db";
import type { Gateway } from "./alif";
import { checkPayment, nextCheck } from "./payments";

/** Payments asked about in one round. */
const BATCH = 20;

/** Takes the payments whose time has come, moving their next time first: another worker, or a crash, never asks twice at once. */
async function claimDue(now: Date): Promise<string[]> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; createdAt: Date }[]>`
      SELECT "id", "createdAt" FROM "Payment" WHERE "status" = 'waiting' AND "nextCheckAt" <= ${now.toISOString()}::timestamp
      ORDER BY "nextCheckAt" LIMIT ${BATCH} FOR UPDATE SKIP LOCKED`;
    for (const { id, createdAt } of rows) await tx.payment.update({ where: { id }, data: { nextCheckAt: nextCheck(createdAt, now) } });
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

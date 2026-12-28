// Fills in whether sent messages arrived: OsonSMS's delivery state for SMS, Expo's receipts for push. Email has no
// delivery report, so it stays "sent". Runs every few minutes in the service (index.ts), never in tests.
// Every ready SMS provider is asked about the SMS it sent itself, so switching between OsonSMS and a backup
// (Twilio, Telnyx) on the Messages page loses no delivery reports, and no provider sees another's ids.
import { prisma } from "@stroybazaar/db";
import type { Providers, SmsProvider } from "./providers/types";
import { DEVICE_NOT_REGISTERED } from "./send";
import { smsProvidersOf } from "./sms-choice";

const MINUTE = 60_000;
/** After a day a state no longer changes, and OsonSMS and Expo stop keeping it. */
const CHECK_FOR_MS = 24 * 60 * MINUTE;
/** OsonSMS states change within minutes: ask each SMS again at most this often. */
const SMS_RECHECK_MS = 2 * MINUTE;
/** Expo has receipts ready about 15 minutes after the send. */
const RECEIPTS_AFTER_MS = 15 * MINUTE;
const SMS_PER_RUN = 200;
const PUSH_PER_RUN = 1000;
/** OsonSMS requests at once. */
const SMS_AT_ONCE = 5;

type Result = { checked: number; failed: number };

async function checkSms(providers: Providers, now: Date): Promise<Result> {
  const result = { checked: 0, failed: 0 };
  for (const sms of smsProvidersOf(providers)) {
    const { checked, failed } = await checkSmsOf(sms, now);
    result.checked += checked;
    result.failed += failed;
  }
  return result;
}

/** The SMS that `sms` sent and that still wait for a delivery report. */
async function checkSmsOf(sms: SmsProvider, now: Date): Promise<Result> {
  const result = { checked: 0, failed: 0 };
  const status = sms.status?.bind(sms);
  if (!status) return result;

  const rows = await prisma.message.findMany({
    where: {
      channel: "sms",
      provider: sms.name,
      status: "sent",
      // A Twilio Verify send's id is a verification, not a message Twilio reports on.
      providerCode: false,
      providerMessageId: { not: null },
      createdAt: { gte: new Date(now.getTime() - CHECK_FOR_MS) },
      OR: [{ deliveryCheckedAt: null }, { deliveryCheckedAt: { lt: new Date(now.getTime() - SMS_RECHECK_MS) } }],
    },
    orderBy: { createdAt: "asc" },
    take: SMS_PER_RUN,
    select: { id: true, providerMessageId: true },
  });

  for (let i = 0; i < rows.length; i += SMS_AT_ONCE) {
    await Promise.all(
      rows.slice(i, i + SMS_AT_ONCE).map(async (row) => {
        try {
          const state = await status(row.providerMessageId!);
          await prisma.message.update({
            where: { id: row.id },
            data: { deliveryCheckedAt: now, ...(state !== "sent" && { status: state }) },
          });
          result.checked++;
        } catch (error) {
          result.failed++;
          console.warn(`[delivery] SMS check failed id=${row.id}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }),
    );
  }
  return result;
}

async function checkPush(providers: Providers, now: Date): Promise<Result> {
  const result = { checked: 0, failed: 0 };
  const receipts = providers.push.receipts?.bind(providers.push);
  if (!receipts) return result;

  const rows = await prisma.message.findMany({
    where: {
      channel: "push",
      status: "sent",
      providerMessageId: { not: null },
      createdAt: { gte: new Date(now.getTime() - CHECK_FOR_MS), lte: new Date(now.getTime() - RECEIPTS_AFTER_MS) },
    },
    orderBy: { createdAt: "asc" },
    take: PUSH_PER_RUN,
    select: { id: true, providerMessageId: true, recipient: true, createdAt: true },
  });
  if (rows.length === 0) return result;

  let answers: Awaited<ReturnType<typeof receipts>>;
  try {
    answers = await receipts(rows.map((r) => r.providerMessageId!));
  } catch (error) {
    console.warn(`[delivery] push receipts failed for ${rows.length} messages: ${error instanceof Error ? error.message : String(error)}`);
    return { checked: 0, failed: 1 };
  }

  for (const row of rows) {
    const receipt = answers[row.providerMessageId!];
    // No receipt yet: asked again next run, until the day is over.
    await prisma.message.update({
      where: { id: row.id },
      data: {
        deliveryCheckedAt: now,
        ...(receipt && { status: receipt.ok ? "delivered" : "undelivered" }),
        ...(receipt && !receipt.ok && { errorCode: receipt.error.slice(0, 100) }),
      },
    });
    // The app is gone from the phone; unless the phone recorded itself again since (signed in, maybe with a new address).
    if (receipt && !receipt.ok && receipt.error === DEVICE_NOT_REGISTERED) {
      await prisma.device.deleteMany({ where: { deviceId: row.recipient, lastSeenAt: { lte: row.createdAt } } });
    }
    result.checked++;
  }
  return result;
}

/** One pass over SMS and push still waiting for a delivery report. A request that fails is counted and skipped. */
export async function checkDeliveries(providers: Providers, now = new Date()): Promise<Result> {
  const sms = await checkSms(providers, now);
  const push = await checkPush(providers, now);
  return { checked: sms.checked + push.checked, failed: sms.failed + push.failed };
}

/** Runs checkDeliveries every `everyMs`, skipping a turn while the last one still runs. Returns a function that stops it. */
export function startDeliveryLoop(providers: Providers, everyMs = 5 * MINUTE): () => void {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const { checked, failed } = await checkDeliveries(providers);
      if (failed > 0) console.warn(`[delivery] checked ${checked}, ${failed} failed`);
    } catch (error) {
      console.error("[delivery] check failed", error);
    } finally {
      running = false;
    }
  }, everyMs);
  timer.unref();
  return () => clearInterval(timer);
}

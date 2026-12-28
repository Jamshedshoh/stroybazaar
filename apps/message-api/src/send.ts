// Sending one message: a log row per provider send, one retry for failures that may pass on a second try,
// and the cost at today's prices.
import { prisma, type MessageChannel } from "@stroybazaar/db";
import { ApiError, unprocessable } from "@stroybazaar/server";
import type { MessagePurpose } from "@stroybazaar/shared";
import { currentDevices } from "./devices";
import { maskCodes } from "./mask";
import { ProviderError, type Providers, type SendResult } from "./providers/types";
import { loadMessageSettings, smsPartPriceFor } from "./settings";
import { loadSmsChoices, pickSms } from "./sms-choice";

export type SendInput =
  | { channel: "sms"; to: { phone: string }; purpose: MessagePurpose; text: string; confidential?: boolean; userId?: string; oneTimeCode?: boolean }
  | { channel: "email"; to: { email: string }; purpose: MessagePurpose; subject: string; text: string; confidential?: boolean; userId?: string }
  | { channel: "push"; to: { userId: string; app?: "buyer" | "supplier" }; purpose: MessagePurpose; title: string; text: string; data?: Record<string, unknown> }
  | { channel: "telegram"; to: { chatId: string }; purpose: MessagePurpose; text: string; confidential?: boolean; userId?: string };

export type MessageSummary = {
  id: string;
  channel: MessageChannel;
  provider: string;
  status: "sent" | "failed";
  parts: number;
  recipient: string;
  /** The provider sent its own code instead of the text (Twilio Verify): checked with checkProviderCode. */
  providerCode: boolean;
};

/** `maybeSent`: some attempt timed out or lost its connection, so the message may still arrive. */
type Outcome = MessageSummary & { retriable: boolean; errorCode: string | null; maybeSent: boolean };

/** Expo's error for a push address whose app is gone from the phone. */
export const DEVICE_NOT_REGISTERED = "DeviceNotRegistered";

const ATTEMPTS = 2;

/** What the log keeps for a Twilio Verify send: our own text (and its digits) never went out. */
export const VERIFY_TEXT = "Twilio Verify code";

// Failures after which the provider may still deliver: it took the message but its answer never came, or (Telnyx's
// IN_PROGRESS) the retry found the first attempt still being processed.
const MAYBE_SENT = new Set(["TIMEOUT", "NETWORK_ERROR", "ETIMEDOUT", "IN_PROGRESS"]);

/** What a failed attempt says, for the log. Anything that isn't a ProviderError (network, timeout) may pass on a retry. */
function describeFailure(error: unknown): { code: string; message: string; retriable: boolean } {
  if (error instanceof ProviderError) return { code: error.code, message: error.message, retriable: error.retriable };
  const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
  return { code: timedOut ? "TIMEOUT" : "NETWORK_ERROR", message: error instanceof Error ? error.message : String(error), retriable: true };
}

/**
 * Sends through `send` and records the result on the row `id`: sent with the provider's id, parts and cost, or
 * failed with the error. A retriable failure is tried once more with the same id, so a provider that saw the first
 * attempt (OsonSMS's txn_id) doesn't send twice.
 */
async function attempt(
  row: { id: string; channel: MessageChannel; provider: string; recipient: string; providerCode: boolean },
  send: () => Promise<SendResult>,
  costOf: (result: SendResult) => number,
): Promise<Outcome> {
  let failure: ReturnType<typeof describeFailure> | undefined;
  // Kept across attempts: a first attempt that timed out may still deliver, whatever the retry answers.
  let maybeSent = false;
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      const result = await send();
      await prisma.message.update({
        where: { id: row.id },
        data: { status: "sent", providerMessageId: result.providerMessageId, parts: result.parts, cost: costOf(result), errorCode: null, errorMessage: null },
      });
      return { ...row, status: "sent", parts: result.parts, retriable: false, errorCode: null, maybeSent: false };
    } catch (error) {
      failure = describeFailure(error);
      maybeSent ||= MAYBE_SENT.has(failure.code);
      if (!failure.retriable) break;
    }
  }
  await prisma.message.update({
    where: { id: row.id },
    data: { status: "failed", errorCode: failure!.code.slice(0, 100), errorMessage: failure!.message.slice(0, 500) },
  });
  console.warn(`[message] not sent id=${row.id} channel=${row.channel} provider=${row.provider} error=${failure!.code}`);
  return { ...row, status: "failed", parts: 1, retriable: failure!.retriable, errorCode: failure!.code, maybeSent };
}

/** Writes the row before sending: a crash mid-send leaves a failed row, never a message missing from the log. */
async function record(data: {
  channel: MessageChannel;
  provider: string;
  purpose: MessagePurpose;
  caller: string;
  userId?: string;
  recipient: string;
  text: string;
  subject?: string;
  title?: string;
  confidential: boolean;
  providerCode?: boolean;
}) {
  const hide = (value: string | undefined) => (value !== undefined && data.confidential ? maskCodes(value) : value);
  return prisma.message.create({
    data: { ...data, text: hide(data.text)!, subject: hide(data.subject), status: "failed", cost: 0 },
    select: { id: true, channel: true, provider: true, recipient: true, providerCode: true },
  });
}


/**
 * The summaries, or 502 NOT_SENT when every send failed (the rows stay in the log). `details.maybeSent`: the last
 * attempt timed out or lost its connection, so the message may still arrive (auth-api then keeps the code).
 */
function finish(outcomes: Outcome[]): MessageSummary[] {
  if (outcomes.every((o) => o.status === "failed")) {
    throw new ApiError(502, "NOT_SENT", "The message could not be sent.", {
      retriable: outcomes.some((o) => o.retriable),
      maybeSent: outcomes.some((o) => o.maybeSent),
    });
  }
  return outcomes.map(({ retriable: _retriable, errorCode: _errorCode, maybeSent: _maybeSent, ...summary }) => summary);
}

export async function sendMessage(input: SendInput, caller: string, providers: Providers): Promise<MessageSummary[]> {
  const prices = await loadMessageSettings();

  if (input.channel === "sms") {
    // The admins' choices on the Messages page, read for every SMS: a switch takes effect with the next one. The main
    // provider when it reaches the number, else the one for other countries.
    const sms = pickSms(providers, await loadSmsChoices(), input.to.phone);
    if (!sms) {
      throw unprocessable("COUNTRY_NOT_SERVED", "SMS can't be sent to numbers in this country yet.");
    }
    // A one-time code through a provider with its own codes (Twilio Verify): it makes, sends and checks the code.
    const verify = input.oneTimeCode ? sms.verify : undefined;
    const confidential = verify ? true : (input.confidential ?? false);
    const row = await record({
      channel: "sms",
      provider: sms.name,
      purpose: input.purpose,
      caller,
      userId: input.userId,
      recipient: input.to.phone,
      text: verify ? VERIFY_TEXT : input.text,
      confidential,
      providerCode: verify !== undefined,
    });
    const outcome = await attempt(
      row,
      () => (verify ? verify.start(input.to.phone) : sms.send({ id: row.id, phone: input.to.phone, text: input.text, confidential })),
      (result) => result.parts * smsPartPriceFor(sms.name, prices),
    );
    return finish([outcome]);
  }

  if (input.channel === "email") {
    const { email } = providers;
    const to = input.to.email.trim().toLowerCase();
    const row = await record({
      channel: "email",
      provider: email.name,
      purpose: input.purpose,
      caller,
      userId: input.userId,
      recipient: to,
      text: input.text,
      subject: input.subject,
      confidential: input.confidential ?? false,
    });
    const outcome = await attempt(row, () => email.send({ id: row.id, to, subject: input.subject, text: input.text }), () => prices.emailPrice);
    return finish([outcome]);
  }

  if (input.channel === "telegram") {
    const { telegram } = providers;
    const row = await record({
      channel: "telegram",
      provider: telegram.name,
      purpose: input.purpose,
      caller,
      userId: input.userId,
      recipient: input.to.chatId,
      text: input.text,
      confidential: input.confidential ?? false,
    });
    // Free: Telegram doesn't charge bots.
    const outcome = await attempt(row, () => telegram.send({ id: row.id, chatId: input.to.chatId, text: input.text }), () => 0);
    return finish([outcome]);
  }

  const { push } = providers;
  const devices = await currentDevices(input.to.userId, input.to.app);
  if (devices.length === 0) throw unprocessable("NO_DEVICES", "This account has no phone with the app to push to.");
  // Each phone in parallel, so one slow push doesn't hold up the rest; summaries keep the devices' order.
  const outcomes = await Promise.all(
    devices.map(async (device) => {
      const row = await record({
        channel: "push",
        provider: push.name,
        purpose: input.purpose,
        caller,
        userId: input.to.userId,
        recipient: device.deviceId,
        text: input.text,
        title: input.title,
        confidential: false,
      });
      const outcome = await attempt(
        row,
        () => push.send({ id: row.id, pushToken: device.pushToken, title: input.title, text: input.text, data: input.data }),
        () => 0,
      );
      if (outcome.errorCode === DEVICE_NOT_REGISTERED) await dropDeadDevice(device);
      return outcome;
    }),
  );
  return finish(outcomes);
}

/** The app is gone from the phone: forget it, unless the phone has since recorded a new push address. */
async function dropDeadDevice(device: { id: string; pushToken: string }) {
  await prisma.device.deleteMany({ where: { id: device.id, pushToken: device.pushToken } });
}

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { prisma, type OtpChannel, type OtpPurpose } from "@stroybazaar/db";
import { ApiError } from "@stroybazaar/server";
import type { SmsSender, SmsSent } from "./sms";

export const OTP_TTL_SECONDS = 300;
const OTP_MAX_ATTEMPTS = 5;
// Codes sent to one phone per window and purpose; extra requests get the same response but no code.
const OTP_PER_TARGET_LIMIT = 3;
const OTP_PER_TARGET_WINDOW_MS = 10 * 60 * 1000;

/** Which code: sent to `target` over `channel` (SMS, or a Telegram chat id), for `purpose` (and, for an account, by `userId`). */
export interface CodeFor {
  target: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  userId?: string;
}

const hashCode = (target: string, code: string) => createHash("sha256").update(`${target}:${code}`).digest("hex");

export const invalidCode = () => new ApiError(401, "OTP_INVALID", "The code is invalid or has expired.");

/** A new 6-digit code for `which`, or null when too many were sent to that target recently. */
export async function issueCode(which: CodeFor): Promise<string | null> {
  const recent = await prisma.otpCode.count({
    where: {
      target: which.target,
      channel: which.channel,
      purpose: which.purpose,
      createdAt: { gt: new Date(Date.now() - OTP_PER_TARGET_WINDOW_MS) },
    },
  });
  if (recent >= OTP_PER_TARGET_LIMIT) return null;
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await prisma.otpCode.create({
    data: { ...which, codeHash: hashCode(which.target, code), expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000) },
  });
  return code;
}

/** Takes back an unused code that never reached anyone, so it neither works nor counts against the 3 per 10 minutes. */
export async function withdrawCode(which: CodeFor, code: string): Promise<void> {
  await prisma.otpCode.deleteMany({
    where: {
      target: which.target,
      channel: which.channel,
      purpose: which.purpose,
      userId: which.userId ?? null,
      codeHash: hashCode(which.target, code),
      consumedAt: null,
    },
  });
}

/**
 * Sends the code `issueCode(which)` gave. When sending fails the request answers 503 CODE_NOT_SENT, so the person
 * knows to try again instead of waiting for a code that isn't coming. The code is withdrawn, unless the failure
 * says it may still arrive (`maybeSent`: a send that timed out): then it is kept, so it works if it does arrive
 * and still counts against the 3 per 10 minutes.
 *
 * When the provider sent its own code instead (Twilio Verify: `providerCodeId`), the row keeps message-api's message
 * id in place of our code's hash, so our code can't be used and the typed one is checked through message-api.
 */
export async function deliverCode(which: CodeFor, code: string, send: () => Promise<SmsSent | void>): Promise<void> {
  let result: SmsSent | void;
  try {
    result = await send();
  } catch (error) {
    const maybeSent = (error as { maybeSent?: unknown })?.maybeSent === true;
    if (!maybeSent) await withdrawCode(which, code);
    const reason = (error as { code?: unknown })?.code ?? (error instanceof Error ? error.message : String(error));
    console.error(`[auth] code not sent purpose=${which.purpose} channel=${which.channel} error=${String(reason)}${maybeSent ? " (may still arrive: kept)" : ""}`);
    throw codeNotSent();
  }
  if (result?.providerCodeId) {
    await prisma.otpCode.updateMany({
      where: {
        target: which.target,
        channel: which.channel,
        purpose: which.purpose,
        userId: which.userId ?? null,
        codeHash: hashCode(which.target, code),
        consumedAt: null,
      },
      data: { codeHash: null, messageId: result.providerCodeId },
    });
  }
}

export const codeNotSent = () => new ApiError(503, "CODE_NOT_SENT", "We couldn't send the code. Try again in a minute.");

/** A code the provider holds (Twilio Verify) couldn't be checked: not a wrong code, so the person tries again. */
export const codeNotChecked = () => new ApiError(503, "CODE_NOT_CHECKED", "We couldn't check the code. Try again in a minute.");

/** What checks a code the provider holds: the SMS sender (message-api's), when it can. */
export type CodeChecker = Pick<SmsSender, "check">;

/**
 * Uses up the newest live code for `which` if `code` matches, else throws 401 OTP_INVALID. Wrong
 * guesses count against the code, which locks after 5; a code works once, for its own purpose only.
 * A code the provider holds (Twilio Verify) is checked through `sms`; 503 CODE_NOT_CHECKED when that fails.
 */
export async function consumeCode(which: CodeFor, code: string, sms: CodeChecker): Promise<void> {
  await consumeAnyCode([which], code, sms);
}

/** Uses up `id` if it is still unused; false when a concurrent request got there first. */
async function useUp(id: string): Promise<boolean> {
  // Consume atomically so a code can only be used once, even under concurrent requests.
  const consumed = await prisma.otpCode.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });
  return consumed.count > 0;
}

/**
 * Like consumeCode, for a step that sent codes more than one way (a sign-in code in Telegram, then by SMS): the
 * newest live code of each candidate is checked, and the one `code` matches is used up and returned. A wrong guess
 * counts against every live candidate, so two codes don't give twice the guesses each.
 *
 * Our own codes are compared here first; a code the provider holds is then checked through `sms` (message-api),
 * newest first. If such a check fails, the answer is 503 CODE_NOT_CHECKED and that code loses no try, but the codes
 * compared here still do: their comparison really failed.
 */
export async function consumeAnyCode(candidates: CodeFor[], code: string, sms: CodeChecker): Promise<CodeFor> {
  const live = [];
  for (const which of candidates) {
    const otp = await prisma.otpCode.findFirst({
      where: { ...which, userId: which.userId ?? null, consumedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "desc" },
    });
    if (otp && otp.attempts < OTP_MAX_ATTEMPTS) live.push({ which, otp });
  }
  if (live.length === 0) throw invalidCode();

  const match = live.find(
    ({ which, otp }) => otp.codeHash !== null && timingSafeEqual(Buffer.from(otp.codeHash, "hex"), Buffer.from(hashCode(which.target, code), "hex")),
  );
  if (match) {
    if (!(await useUp(match.otp.id))) throw invalidCode();
    return match.which;
  }

  // Codes the provider holds, newest first: the first it approves is the one used.
  const held = live.filter(({ otp }) => otp.codeHash === null && otp.messageId !== null).sort((a, b) => b.otp.createdAt.getTime() - a.otp.createdAt.getTime());
  const unchecked = new Set<string>();
  for (const { which, otp } of held) {
    let approved: boolean;
    try {
      if (!sms.check) throw Object.assign(new Error("no code checker"), { code: "NOT_CONFIGURED" });
      approved = await sms.check(otp.messageId!, code);
    } catch (error) {
      const reason = (error as { code?: unknown })?.code ?? (error instanceof Error ? error.name : "unknown");
      console.warn(`[auth] code check failed purpose=${which.purpose} error=${String(reason)}`);
      unchecked.add(otp.id);
      continue;
    }
    if (approved) {
      if (!(await useUp(otp.id))) throw invalidCode();
      return which;
    }
  }

  // A wrong guess counts against every code it was really compared with.
  const tried = live.filter(({ otp }) => !unchecked.has(otp.id)).map(({ otp }) => otp.id);
  if (tried.length > 0) await prisma.otpCode.updateMany({ where: { id: { in: tried } }, data: { attempts: { increment: 1 } } });
  throw unchecked.size > 0 ? codeNotChecked() : invalidCode();
}

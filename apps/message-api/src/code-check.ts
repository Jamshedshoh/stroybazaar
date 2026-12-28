// Checking a code a provider made and sent itself (Twilio Verify, see send.ts): message-api asks the provider whether
// the code the person typed is right. The service that sent the code is the only one that can check it.
import { prisma } from "@stroybazaar/db";
import { ApiError } from "@stroybazaar/server";
import type { Providers } from "./providers/types";
import { smsProvidersOf } from "./sms-choice";

const notFound = () => new ApiError(404, "MESSAGE_NOT_FOUND", "No code to check for this message.");
const checkFailed = () => new ApiError(502, "CHECK_FAILED", "The code could not be checked.");

/**
 * Whether `code` is the code the provider sent in message `id`. Uses the provider that sent it, set up as it is now,
 * whatever SMS provider admins have chosen since. 404 MESSAGE_NOT_FOUND for a message that isn't `caller`'s provider
 * code; 502 CHECK_FAILED when the provider can't tell (or is no longer set up), so it isn't taken for a wrong code.
 */
export async function checkProviderCode(id: string, code: string, caller: string, providers: Providers): Promise<{ approved: boolean }> {
  const row = await prisma.message.findFirst({
    where: { id, channel: "sms", providerCode: true, caller },
    select: { id: true, provider: true, recipient: true },
  });
  if (!row) throw notFound();
  const verify = smsProvidersOf(providers).find((sms) => sms.name === row.provider)?.verify;
  if (!verify) {
    console.warn(`[message] code check failed id=${row.id} error=NOT_CONFIGURED (${row.provider} has no code verifier)`);
    throw checkFailed();
  }
  try {
    return { approved: await verify.check(row.recipient, code) };
  } catch (error) {
    const reason = (error as { code?: unknown })?.code ?? (error instanceof Error ? error.name : "unknown");
    console.warn(`[message] code check failed id=${row.id} error=${String(reason)}`);
    throw checkFailed();
  }
}

import { prisma, type HelpAudience, type HelpRequest, type HelpRequestMessage, type HelpRequestSource, type HelpTopic, type Prisma } from "@stroybazaar/db";
import { ApiError } from "@stroybazaar/server";
import { HELP_DAILY_NEW_LIMIT, statusAfterPersonMessage } from "@stroybazaar/shared";

const DAY_MS = 24 * 3600_000;

export type OpenRequestInput = {
  audience: HelpAudience;
  topic: HelpTopic;
  source: HelpRequestSource;
  text: string;
  userId?: string | null;
  supplierId?: string | null;
  orderId?: string | null;
  telegramContactId?: string | null;
};

/** Opens a request with its first message. At most HELP_DAILY_NEW_LIMIT a day per account and per Telegram chat (429). */
export async function openRequest(input: OpenRequestInput): Promise<HelpRequest> {
  const who: Prisma.HelpRequestWhereInput[] = [];
  if (input.userId) who.push({ userId: input.userId });
  if (input.telegramContactId) who.push({ telegramContactId: input.telegramContactId });
  if (who.length === 0) throw new Error("A request needs an account or a Telegram chat");

  const recent = await prisma.helpRequest.count({ where: { OR: who, createdAt: { gte: new Date(Date.now() - DAY_MS) } } });
  if (recent >= HELP_DAILY_NEW_LIMIT) {
    throw new ApiError(429, "TOO_MANY_REQUESTS", `At most ${HELP_DAILY_NEW_LIMIT} new requests a day: write in an open one instead.`);
  }
  return prisma.helpRequest.create({
    data: {
      audience: input.audience,
      topic: input.topic,
      source: input.source,
      userId: input.userId ?? null,
      supplierId: input.supplierId ?? null,
      orderId: input.orderId ?? null,
      telegramContactId: input.telegramContactId ?? null,
      messages: { create: { author: "person", authorId: input.userId ?? null, text: input.text } },
    },
  });
}

/** Adds the person's message; a waiting or closed request opens again. */
export function addPersonMessage(request: HelpRequest, text: string, authorId: string | null): Promise<HelpRequestMessage> {
  return prisma.$transaction(async (tx) => {
    const message = await tx.helpRequestMessage.create({ data: { requestId: request.id, author: "person", authorId, text } });
    await tx.helpRequest.update({
      where: { id: request.id },
      data: { status: statusAfterPersonMessage(request.status), lastMessageAt: message.createdAt },
    });
    return message;
  });
}

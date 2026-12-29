import { prisma, type Prisma } from "@stroybazaar/db";
import type { z } from "@stroybazaar/server";
import type * as S from "./schemas";
import { photosOf, STALE_MS, type Failure } from "./turn";

type Out<T extends z.ZodType> = z.input<T>;

export const conversationInclude = {
  messages: { where: { shown: { not: null } }, orderBy: { seq: "asc" } },
  cards: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.AssistantConversationInclude;
type Loaded = Prisma.AssistantConversationGetPayload<{ include: typeof conversationInclude }>;

export const isWorking = (c: { workingSince: Date | null }) => !!c.workingSince && Date.now() - c.workingSince.getTime() < STALE_MS;

const SAVING_MS = 2 * 60_000;
/** Saving never takes this long: the server that was at it is gone, and nobody knows whether the card was saved. */
export const isSavingLost = (card: { status: string; savingSince: Date | null }) =>
  card.status === "saving" && !!card.savingSince && Date.now() - card.savingSince.getTime() > SAVING_MS;
export const cardStatus = (card: Loaded["cards"][number]) => (isSavingLost(card) ? "unknown" : card.status);

export function serializeCard(card: Loaded["cards"][number], messages: Loaded["messages"]): Out<typeof S.Card> {
  // Under the last thing said in its turn: the answer, or the question while there is no answer yet.
  const next = messages.find((m) => m.role === "user" && m.seq > card.turnSeq)?.seq ?? Infinity;
  const after = messages.filter((m) => m.seq >= card.turnSeq && m.seq < next).at(-1);
  return {
    id: card.id,
    afterMessageId: after?.id ?? "",
    card: card.card as unknown as Out<typeof S.Card>["card"],
    status: cardStatus(card),
    resultId: card.resultId,
    error: card.error,
  };
}

export const serializeConversation = (c: Loaded): Out<typeof S.Conversation> => ({
  id: c.id,
  working: isWorking(c),
  // Stale: the server that was answering is gone.
  failure: c.workingSince && !isWorking(c) ? "error" : (c.failure as Failure | null),
  messages: c.messages.map((m) => ({
    id: m.id,
    from: m.role === "user" ? "you" : "assistant",
    text: m.shown!,
    fileIds: photosOf(m.content),
    createdAt: m.createdAt.toISOString(),
  })),
  cards: c.cards.map((card) => serializeCard(card, c.messages)),
});

export const loadConversation = async (id: string) =>
  serializeConversation(await prisma.assistantConversation.findUniqueOrThrow({ where: { id }, include: conversationInclude }));

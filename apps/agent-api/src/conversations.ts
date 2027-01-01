import { prisma, type Prisma } from "@stroybazaar/db";
import { conflict, unprocessable, type z } from "@stroybazaar/server";
import { tajikToday, type AssistantCard } from "@stroybazaar/shared";
import { contextOf } from "./prompt";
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

/** The app sent this message before; only the answer to it was lost. */
export const alreadySent = async (conversationId: string, id: string | undefined, db: Prisma.TransactionClient = prisma) =>
  !!id && (await db.assistantMessage.count({ where: { id, conversationId } })) > 0;

/**
 * Claims the conversation for one answer and adds the supplier's message and what the app knows to its history.
 * `runTurn` answers it. False when the message was there already.
 */
export async function addMessage(id: string, owner: { supplierId: string; userId: string }, body: z.output<typeof S.SendMessage>): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    // One at a time, so that a second copy of a message sees the first, even when its answer is already done.
    await tx.$queryRaw`SELECT "id" FROM "AssistantConversation" WHERE "id" = ${id} FOR UPDATE`;
    if (await alreadySent(id, body.id, tx)) return false;
    const claimed = await tx.assistantConversation.updateMany({
      where: { id, OR: [{ workingSince: null }, { workingSince: { lt: new Date(Date.now() - STALE_MS) } }] },
      data: { workingSince: new Date(), failure: null },
    });
    if (!claimed.count) throw conflict("ASSISTANT_BUSY", "The assistant is still answering the last message.");
    const linked = await tx.assistantFile.updateMany({
      where: { id: { in: body.fileIds }, ...owner, conversationId: null },
      data: { conversationId: id },
    });
    if (linked.count !== body.fileIds.length) throw unprocessable("UNKNOWN_FILE", "Add the photo again.");

    const [last, cards, earlier] = await Promise.all([
      tx.assistantMessage.findFirst({ where: { conversationId: id }, orderBy: { seq: "desc" } }),
      tx.assistantCard.findMany({ where: { conversationId: id }, orderBy: { createdAt: "asc" } }),
      tx.assistantMessage.findMany({ where: { conversationId: id, role: "user", shown: { not: null } }, orderBy: { seq: "asc" }, select: { shown: true } }),
    ]);
    const rows: Omit<Prisma.AssistantMessageCreateManyInput, "conversationId" | "seq">[] = [];
    // The last message got no answer. Claude wants one before the next message, and the history can't be changed.
    if (last && last.role !== "assistant") {
      rows.push({ role: "assistant", content: [{ type: "text", text: "(A technical problem cut this answer off. The supplier saw no reply.)" }] });
    }
    rows.push(
      {
        id: body.id,
        role: "user",
        content: [...body.fileIds.map((fileId) => ({ type: "photo", fileId })), ...(body.text ? [{ type: "text", text: body.text }] : [])],
        shown: body.text,
      },
      {
        role: "system",
        content: contextOf({
          today: tajikToday(),
          locale: body.locale,
          texts: [...earlier.map((m) => m.shown!), body.text],
          page: body.page,
          fileIds: body.fileIds,
          cards: cards.map((c) => ({ id: c.id, kind: (c.card as unknown as AssistantCard).kind, status: cardStatus(c), resultId: c.resultId })),
        }),
      },
    );
    await tx.assistantMessage.createMany({ data: rows.map((row, i) => ({ ...row, conversationId: id, seq: (last?.seq ?? 0) + 1 + i })) });
    return true;
  });
}

import { prisma, type Prisma } from "@stroybazaar/db";
import { ApiError, conflict, notFound, SupplierHeader, supplierIdOf, unprocessable, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import { tajikToday, type AssistantCard } from "@stroybazaar/shared";
import type { Ask } from "../claude";
import { cardStatus, conversationInclude, loadConversation, serializeConversation } from "../conversations";
import { loadSettings, reachedLimit } from "../limits";
import { contextOf } from "../prompt";
import * as S from "../schemas";
import { runTurn, STALE_MS } from "../turn";

/** A chat left this long is closed: every new message pays for reading the whole history again. */
const FRESH_MS = 24 * 60 * 60 * 1000;

export type ChatOptions = { ask: Ask | null; mcpUrl: string; model: string };

/** A person's chats are theirs alone, and apart for each supplier they work for. */
export const ownerOf = (user: AuthUser, headers: { "x-supplier-id"?: string }) => ({ supplierId: supplierIdOf(user, headers), userId: user.id });

/** The signed-in person's token, to work with supplier-api and media-api as them. */
export const tokenOf = (req: { header(name: string): string | undefined }) => req.header("authorization")!.split(" ")[1]!;

export function registerConversationRoutes(api: ApiRouter, options: ChatOptions) {
  const common = { tags: ["Chat"], access: "authenticated" as const, headers: SupplierHeader };

  async function unavailableReason(supplierId: string) {
    if (!options.ask) return "not_set_up" as const;
    if (!(await loadSettings()).enabled) return "off" as const;
    return reachedLimit(supplierId);
  }

  api.route({
    ...common,
    method: "get",
    path: "/assistant",
    summary: "Whether the assistant can answer now",
    response: { status: 200, description: "OK.", schema: S.Availability },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const reason = await unavailableReason(supplierIdOf(user, headers));
      return { available: !reason, reason };
    },
  });

  api.route({
    ...common,
    method: "get",
    path: "/conversations/latest",
    summary: "The chat to go on with",
    description: "The person's last chat for this supplier, from any device; null when there is none from the last 24 hours.",
    response: { status: 200, description: "OK.", schema: S.Conversation.nullable() },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const latest = await prisma.assistantConversation.findFirst({
        where: { ...ownerOf(user, headers), updatedAt: { gte: new Date(Date.now() - FRESH_MS) } },
        orderBy: { updatedAt: "desc" },
        include: conversationInclude,
      });
      return latest && serializeConversation(latest);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/conversations",
    summary: "Start a chat",
    response: { status: 201, description: "Started.", schema: S.Conversation },
    errors: [403, 409],
    handler: async ({ user, headers }) =>
      serializeConversation(await prisma.assistantConversation.create({ data: ownerOf(user, headers), include: conversationInclude })),
  });

  api.route({
    ...common,
    method: "get",
    path: "/conversations/{conversationId}",
    summary: "A chat",
    description: "While `working` is true, ask again every second or so.",
    params: S.ConversationParams,
    response: { status: 200, description: "OK.", schema: S.Conversation },
    errors: [403, 404, 409],
    handler: async ({ user, headers, params }) => {
      const found = await prisma.assistantConversation.findFirst({
        where: { id: params.conversationId, ...ownerOf(user, headers) },
        include: conversationInclude,
      });
      if (!found) throw notFound("Conversation");
      return serializeConversation(found);
    },
  });

  api.route({
    ...common,
    method: "post",
    path: "/conversations/{conversationId}/messages",
    summary: "Write to the assistant",
    description:
      "Answers at once with `working: true`; the assistant's answer appears in the chat. 409 `ASSISTANT_BUSY` while it is still answering the last message, 503 `ASSISTANT_UNAVAILABLE` with `details.reason` when it can't answer.",
    params: S.ConversationParams,
    body: S.SendMessage,
    response: { status: 201, description: "Sent.", schema: S.Conversation },
    errors: [403, 404, 409, 503],
    handler: async ({ req, user, headers, params, body }) => {
      const owner = ownerOf(user, headers);
      const id = params.conversationId;
      if (!(await prisma.assistantConversation.count({ where: { id, ...owner } }))) throw notFound("Conversation");
      const reason = await unavailableReason(owner.supplierId);
      const { ask } = options;
      if (reason || !ask) throw new ApiError(503, "ASSISTANT_UNAVAILABLE", "The assistant can't answer right now.", { reason });

      await prisma.$transaction(async (tx) => {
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

        const [last, cards] = await Promise.all([
          tx.assistantMessage.findFirst({ where: { conversationId: id }, orderBy: { seq: "desc" } }),
          tx.assistantCard.findMany({ where: { conversationId: id }, orderBy: { createdAt: "asc" } }),
        ]);
        const rows: Omit<Prisma.AssistantMessageCreateManyInput, "conversationId" | "seq">[] = [];
        // The last message got no answer. Claude wants one before the next message, and the history can't be changed.
        if (last && last.role !== "assistant") {
          rows.push({ role: "assistant", content: [{ type: "text", text: "(A technical problem cut this answer off. The supplier saw no reply.)" }] });
        }
        rows.push(
          {
            role: "user",
            content: [...body.fileIds.map((fileId) => ({ type: "photo", fileId })), ...(body.text ? [{ type: "text", text: body.text }] : [])],
            shown: body.text,
          },
          {
            role: "system",
            content: contextOf({
              today: tajikToday(),
              locale: body.locale,
              page: body.page,
              fileIds: body.fileIds,
              cards: cards.map((c) => ({ id: c.id, kind: (c.card as unknown as AssistantCard).kind, status: cardStatus(c), resultId: c.resultId })),
            }),
          },
        );
        await tx.assistantMessage.createMany({ data: rows.map((row, i) => ({ ...row, conversationId: id, seq: (last?.seq ?? 0) + 1 + i })) });
      });

      const sent = await loadConversation(id);
      void runTurn({ ...options, ask }, id, { token: tokenOf(req), supplierId: owner.supplierId }, user.id);
      return sent;
    },
  });
}

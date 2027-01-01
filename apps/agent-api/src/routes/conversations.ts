import { prisma } from "@stroybazaar/db";
import { ApiError, notFound, startTrial, SupplierHeader, supplierIdOf, type ApiRouter, type AuthUser } from "@stroybazaar/server";
import type { Ask } from "../claude";
import { addMessage, alreadySent, conversationInclude, loadConversation, serializeConversation } from "../conversations";
import { isFrozen, loadSettings, premiumOf, reachedLimit } from "../limits";
import * as S from "../schemas";
import { runTurn } from "../turn";

/** A chat left this long is closed: every new message pays for reading the whole history again. */
const FRESH_MS = 24 * 60 * 60 * 1000;

export type ChatOptions = { ask: Ask | null; mcpUrl: string };

/** A person's chats are theirs alone, and apart for each supplier they work for. */
export const ownerOf = (user: AuthUser, headers: { "x-supplier-id"?: string }) => ({ supplierId: supplierIdOf(user, headers), userId: user.id });

/** The signed-in person's token, to work with supplier-api and media-api as them. */
export const tokenOf = (req: { header(name: string): string | undefined }) => req.header("authorization")!.split(" ")[1]!;

export function registerConversationRoutes(api: ApiRouter, options: ChatOptions) {
  const common = { tags: ["Chat"], access: "authenticated" as const, headers: SupplierHeader };

  /** Why the assistant can't answer, if so. Without a pass it is `off`, the reason apps from before passes know; `premium` tells the rest. */
  async function availabilityFor({ supplierId, userId }: { supplierId: string; userId: string }) {
    const { enabled } = await loadSettings();
    // While it is off for everyone, a pass wouldn't help: don't speak of one.
    const premium = enabled ? await premiumOf(supplierId) : undefined;
    const reasonNow = async () => {
      if (!options.ask) return "not_set_up" as const;
      if (!enabled || premium?.state === "none") return "off" as const;
      return (await reachedLimit(supplierId)) ?? ((await isFrozen(userId)) ? ("user_limit" as const) : null);
    };
    return { reason: await reasonNow(), premium };
  }

  api.route({
    ...common,
    method: "get",
    path: "/assistant",
    summary: "Whether the assistant can answer now",
    response: { status: 200, description: "OK.", schema: S.Availability },
    errors: [403, 409],
    handler: async ({ user, headers }) => {
      const { reason, premium } = await availabilityFor(ownerOf(user, headers));
      return { available: !reason, reason, premium };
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
      if (await alreadySent(id, body.id)) return loadConversation(id);
      const { reason, premium } = await availabilityFor(owner);
      const { ask } = options;
      if (reason || !ask) throw new ApiError(503, "ASSISTANT_UNAVAILABLE", "The assistant can't answer right now.", { reason, premium });

      const added = await addMessage(id, owner, body);
      const sent = await loadConversation(id);
      if (added) {
        // The free days begin when the assistant is first used.
        if (premium?.state === "trial_ready") await startTrial(owner.supplierId, "assistant");
        void runTurn({ ...options, ask }, id, { token: tokenOf(req), supplierId: owner.supplierId }, user.id);
      }
      return sent;
    },
  });
}

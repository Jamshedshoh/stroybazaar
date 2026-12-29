import { ApiRequestError } from "@stroybazaar/api-client";
import { prisma } from "@stroybazaar/db";
import { ApiError, notFound, SupplierHeader, z, type ApiRouter } from "@stroybazaar/server";
import { approveCard, type SaveOptions } from "../approve";
import { conversationInclude, serializeCard } from "../conversations";
import * as S from "../schemas";
import { ownerOf, tokenOf } from "./conversations";

export function registerCardRoutes(api: ApiRouter, options: SaveOptions) {
  api.route({
    method: "post",
    path: "/cards/{cardId}/approve",
    tags: ["Cards"],
    summary: "Save a card: add the product or move the order",
    description:
      "The supplier's tap. Saves through supplier-api as them, once: 409 `CARD_NOT_OPEN` for a card already used or replaced. `draft` holds the supplier's changes to a product. 422 `CARD_INCOMPLETE` with `details.needs` when something is missing. Works while the assistant is switched off. The answer's `status` says how it went.",
    access: "authenticated",
    headers: SupplierHeader,
    params: S.CardParams,
    body: z.object({ draft: S.ProductDraft.optional() }).openapi("ApproveCard"),
    response: { status: 200, description: "Tried; see `status`.", schema: S.Card },
    errors: [403, 404, 409, 503],
    handler: async ({ req, user, headers, params, body }) => {
      const owner = ownerOf(user, headers);
      const row = await prisma.assistantCard.findFirst({ where: { id: params.cardId, conversation: owner } });
      if (!row) throw notFound("Card");
      try {
        await approveCard(row, body.draft, options, { token: tokenOf(req), supplierId: owner.supplierId });
      } catch (error) {
        if (error instanceof ApiError) throw error;
        // Before the card was claimed: nothing was saved, and it stays as it was.
        console.error(`assistant card check failed: ${error instanceof ApiRequestError ? `${error.status} ${error.code}` : error instanceof Error ? error.name : "error"}`);
        throw new ApiError(503, "UNAVAILABLE", "This can't be saved right now. Try again in a moment.");
      }
      const { cards, messages } = await prisma.assistantConversation.findUniqueOrThrow({ where: { id: row.conversationId }, include: conversationInclude });
      return serializeCard(cards.find((card) => card.id === row.id)!, messages);
    },
  });
}

import { timesTyped, type AssistantCard, type ProductCard } from "@stroybazaar/shared";

/**
 * Holds a prepared card to what really happened in the chat, whatever Claude said: a price is kept only when the
 * supplier wrote it, or when it is marked as read from a photo and there is one; the picture must be from this chat.
 * A number that is also the quantity has to be written twice: "200 bags" is no price.
 */
export function holdToChat(card: AssistantCard, chat: { typed: string[]; fileIds: string[] }): { card: AssistantCard; note?: string } {
  if (card.kind !== "product") return { card };
  const draft = { ...card.draft };
  if (draft.photoId && !chat.fileIds.includes(draft.photoId)) draft.photoId = null;
  const typed = draft.price === null ? 0 : timesTyped(draft.price, chat.typed);
  let note: string | undefined;
  if (draft.price === null) draft.priceSource = null;
  else if (draft.priceSource === "photo" ? chat.fileIds.length > 0 : typed > (draft.price === draft.stock ? 1 : 0)) draft.priceSource ??= "typed";
  else {
    draft.price = draft.priceSource = null;
    note = "The price was left blank: the supplier hasn't written it. Ask them for the price.";
  }
  return { card: { ...card, draft, needs: withPrice(card.needs, draft.price) }, note };
}

/** The needs in the form's order, with the price as it is now. */
function withPrice(needs: ProductCard["needs"], price: number | null) {
  const before = needs.filter((need) => need !== "price" && need !== "stock");
  return [...before, ...(price === null ? ["price"] : []), ...needs.filter((need) => need === "stock")];
}

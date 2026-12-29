"use client";

import { Alert, cx } from "@stroybazaar/ui";
import { useEffect, useRef } from "react";
import { useI18n } from "../i18n-provider";
import { photoUrl, type CardRow, type Conversation } from "./client";
import { OrderCard } from "./order-card";
import { ProductCard } from "./product-card";

export function Messages({ conversation, supplierId, open, onCard, onStale }: {
  conversation: Conversation;
  supplierId: string;
  open: boolean;
  /** A card's new state, after a tap. */
  onCard: (card: CardRow) => void;
  /** The card was used elsewhere: load the chat again. */
  onStale: () => void;
}) {
  const { t } = useI18n();
  const { messages, cards, working, failure } = conversation;
  const list = useRef<HTMLDivElement>(null);
  // Down to what is new; a card changing its state doesn't move the page.
  const length = messages.length + cards.length;
  useEffect(() => {
    if (open && list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [open, length, working, conversation.id]);

  const show = (card: CardRow) => {
    const shared = { row: card, supplierId, onCard, onStale };
    // Keyed by the card alone, so what is being changed on it survives every reload.
    return card.card.kind === "product" ? <ProductCard key={card.id} {...shared} card={card.card} /> : <OrderCard key={card.id} {...shared} card={card.card} />;
  };

  return (
    <div ref={list} className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
      {messages.map((message) => (
        <div key={message.id} className="space-y-3">
          <div className={cx("flex flex-col gap-1.5", message.from === "you" ? "items-end" : "items-start")}>
            {message.fileIds.length > 0 && (
              <div className="flex flex-wrap justify-end gap-1.5">
                {message.fileIds.map((id) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={id} src={photoUrl(id, supplierId)} alt={t("assistant.photo")} className="h-32 w-32 rounded-lg border border-stone-200 bg-stone-100 object-cover" />
                ))}
              </div>
            )}
            {message.text && (
              <p className={cx("max-w-[85%] rounded-xl px-3 py-2 text-sm break-words whitespace-pre-wrap", message.from === "you" ? "bg-brand-100" : "border border-stone-200 bg-white")}>{message.text}</p>
            )}
          </div>
          {cards.filter((card) => card.afterMessageId === message.id).map(show)}
        </div>
      ))}
      {working && <p className="animate-pulse text-sm text-stone-500">{t("assistant.working")}</p>}
      {failure && <Alert tone="warning">{t(failure === "error" ? "assistant.failed" : `assistant.off.${failure}`)}</Alert>}
    </div>
  );
}

"use client";

import type { AgentApi } from "@stroybazaar/api-client";
import { cityName } from "@stroybazaar/shared";
import { Alert, buttonClass, Card } from "@stroybazaar/ui";
import Link from "next/link";
import { useRef, useState } from "react";
import { shortId } from "@/lib/format";
import { useI18n } from "../i18n-provider";
import { ask, AssistantError, type CardRow } from "./client";

const CODES = ["UNAVAILABLE", "ORDER_CHANGED"] as const;

export function OrderCard({ row, card, supplierId, onCard, onStale }: { row: CardRow; card: AgentApi["OrderMoveCard"]; supplierId: string; onCard: (card: CardRow) => void; onStale: () => void }) {
  const { t, text, money, number, locale } = useI18n();
  const [saving, setSaving] = useState(false);
  const [offline, setOffline] = useState(false);
  const busy = useRef(false);

  const move = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setOffline(false);
    try {
      onCard(await ask<CardRow>(`cards/${row.id}/approve`, supplierId, {}));
    } catch (error) {
      if (!(error instanceof AssistantError && error.code === "CARD_NOT_OPEN")) setOffline(true);
      // It may have been saved before the connection was cut.
      onStale();
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const known = CODES.find((code) => code === row.error);
  const inProgress = saving || row.status === "saving";
  const openOrders = (
    <Link href="/orders" className="text-sm font-medium text-brand-700 hover:underline">
      {t("assistant.card.openOrders")}
    </Link>
  );
  return (
    <Card className="space-y-2 p-3 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{t("assistant.card.order", { id: shortId(card.orderId) })}</span>
        <span className="font-semibold">{money(card.total)}</span>
      </div>
      <ul className="text-stone-700">
        {card.lines.map((line, i) => (
          <li key={i}>
            {text(line.name)} · {number(line.quantity)} {text(line.unit)}
          </li>
        ))}
      </ul>
      <p className="text-stone-600">
        {t(card.pickup ? "way.pickupAddress" : "field.address")}: {card.address}, {cityName(card.city, locale)}
      </p>
      {row.status === "done" ? (
        <>
          <Alert tone="success">{t("assistant.card.moved", { status: t(`orderStatus.${card.to}`) })}</Alert>
          {openOrders}
        </>
      ) : row.status === "replaced" ? (
        <p className="text-stone-500">{t("assistant.card.replaced")}</p>
      ) : (
        <>
          {(offline || row.status === "failed" || row.status === "unknown") && !inProgress && <Alert>{t(offline ? "assistant.error.UNAVAILABLE" : known ? `assistant.error.${known}` : "assistant.error.order")}</Alert>}
          {row.status === "unknown" || row.error === "ORDER_CHANGED" ? (
            openOrders
          ) : (
            <button type="button" disabled={inProgress} onClick={() => void move()} className={buttonClass("primary", "sm")}>
              {inProgress ? t("assistant.card.saving") : t(`orders.advance.${card.to}`)}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

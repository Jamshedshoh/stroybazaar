"use client";

import { priceStep, type PriceRange } from "@stroybazaar/shared";
import { Alert, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { setDeliveryPrice } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";

/** What the buyer pays for delivery, with the final price as it is typed. An unusual price is asked about once. */
export function PriceForm({ orderId, supplierId, products, range, price }: { orderId: string; supplierId: string; products: number; range: PriceRange | null; price: number | null }) {
  const { t, money } = useI18n();
  const [typed, setTyped] = useState(price === null ? "" : String(price));
  const [asked, setAsked] = useState<number | null>(null);
  const { amount, next } = priceStep(typed, range, asked);
  return (
    // Before the form sends anything, also with Enter: an unusual price is asked about first.
    <div
      onSubmitCapture={(event) => {
        if (next === "send" || next === "confirm") return;
        event.preventDefault();
        event.stopPropagation();
        setAsked(amount);
      }}
    >
      <ActionForm action={setDeliveryPrice} className="space-y-3" successMessage={false} keepInput>
        <input type="hidden" name="orderId" value={orderId} />
        <input type="hidden" name="supplierId" value={supplierId} />
        <p className="text-sm text-stone-600">{t("price.hint")}</p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t("price.field")} hint={range ? t("price.range", { min: money(range.min), max: money(range.max) }) : undefined}>
            <input name="price" inputMode="decimal" required autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} className={inputClass} />
          </Field>
          {amount !== null && (
            <p className="pb-2 text-sm">
              {t("price.final")}: <span className="font-semibold">{money(products + amount)}</span>
            </p>
          )}
        </div>
        {typed.trim() !== "" && amount === null && <p className="text-sm text-red-700">{t("price.bad")}</p>}
        {next === "confirm" && range && <Alert tone="warning">{t("price.outside", { min: money(range.min), max: money(range.max), price: money(amount!) })}</Alert>}
        <SubmitButton size="sm">{next === "confirm" ? t("price.sure", { price: money(amount!) }) : t("price.send")}</SubmitButton>
      </ActionForm>
    </div>
  );
}

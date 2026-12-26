"use client";

import type { SupplierApi } from "@stroybazaar/api-client";
import { cx, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { useState } from "react";
import { createCampaign } from "@/lib/actions";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";
import { Localized } from "./product-form";

type Kind = SupplierApi["CampaignKind"];
type Product = { id: string; name: SupplierApi["LocalizedText"]; price: number; unit: SupplierApi["LocalizedText"] };

/**
 * A new campaign: the kinds this supplier may run, its title in three languages, its days, and the
 * products with a percent or a sale price each. The API checks the limits and says what's wrong.
 */
export function CampaignForm({ supplierId, kinds, products, today }: { supplierId: string; kinds: Kind[]; products: Product[]; today: string }) {
  const { t, text, money } = useI18n();
  const [kind, setKind] = useState<Kind>(kinds[0]!);
  const [startsOn, setStartsOn] = useState(today);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <ActionForm action={createCampaign} className="space-y-6">
      <input type="hidden" name="supplierId" value={supplierId} />
      <Localized name="title" label={t("campaigns.name")} />

      {kinds.length > 1 ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("campaigns.kind")}</legend>
          <div className="flex flex-wrap gap-4">
            {kinds.map((k) => (
              <label key={k} className="flex items-center gap-2 text-sm">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="accent-stone-900" />
                {t(`campaigns.kind.${k}`)}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <input type="hidden" name="kind" value={kind} />
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("campaigns.startsOn")}>
          <input type="date" name="startsOn" required min={today} value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className={inputClass} />
        </Field>
        <Field label={t("campaigns.endsOn")} hint={t("campaigns.endsOnHint")}>
          <input type="date" name="endsOn" required min={startsOn || today} defaultValue={startsOn} className={inputClass} />
        </Field>
        {kind === "percent" && (
          <Field label={t("campaigns.percent")}>
            <input type="number" name="percent" required min={1} max={90} step={1} className={inputClass} />
          </Field>
        )}
      </div>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("campaigns.products")}</legend>
        <p className="mb-2 text-sm text-stone-600">{t(kind === "percent" ? "campaigns.productsHint.percent" : "campaigns.productsHint.fixedPrice")}</p>
        {products.length === 0 ? (
          <p className="text-sm text-stone-500">{t("campaigns.noProducts")}</p>
        ) : (
          <ul className="max-h-96 divide-y divide-stone-100 overflow-y-auto rounded-lg border border-stone-200">
            {products.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <input type="checkbox" name="productId" value={p.id} checked={picked.has(p.id)} onChange={() => toggle(p.id)} className="accent-stone-900" />
                  <span className="truncate">{text(p.name)}</span>
                  <span className="whitespace-nowrap text-stone-500">
                    {money(p.price)} / {text(p.unit)}
                  </span>
                </label>
                {kind === "fixedPrice" && (
                  <input
                    type="number"
                    name={`salePrice.${p.id}`}
                    min={0.01}
                    max={p.price}
                    step={0.01}
                    required={picked.has(p.id)}
                    disabled={!picked.has(p.id)}
                    placeholder={t("campaigns.salePrice")}
                    aria-label={`${t("campaigns.salePrice")}: ${text(p.name)}`}
                    className={cx(inputClass, "w-32")}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </fieldset>

      <SubmitButton>{t("campaigns.submit")}</SubmitButton>
    </ActionForm>
  );
}

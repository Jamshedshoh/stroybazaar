"use client";

import type { Api } from "@stroybazaar/api-client";
import { Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { createRfq } from "@/lib/actions";
import { QuantityInput } from "./add-to-cart";
import { useI18n } from "./i18n-provider";
import { RfqProductSearch } from "./rfq-product-search";
import { Alert, Badge, buttonClass, Card, Field, inputClass } from "@stroybazaar/ui";

type PickedProduct = Pick<Api["ProductSuggestion"], "id" | "name" | "unit" | "supplierName">;

/** A catalog product, or an item the buyer typed because nobody lists it. */
type Line = { key: number; quantity: number } & (
  | { product: PickedProduct }
  | { product: null; name: string; unit: string; description: string }
);
type CustomLine = Extract<Line, { product: null }>;

const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export function RfqBuilder({
  initialProduct,
  cityLabel,
}: {
  initialProduct?: PickedProduct;
  /** The buyer's chosen city; the request goes to suppliers serving it. */
  cityLabel: string;
}) {
  const { t, text } = useI18n();
  const nextKey = useRef(1);
  const [lines, setLines] = useState<Line[]>(initialProduct ? [{ key: 0, product: initialProduct, quantity: 100 }] : []);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const change = (key: number, values: Partial<Omit<CustomLine, "key" | "product">>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...values } : line)));

  const submit = (form: FormData) => {
    if (lines.length === 0) {
      setError(t("rfq.form.noItems"));
      return;
    }
    if (lines.some((line) => !line.product && (!line.name.trim() || !line.unit.trim()))) {
      setError(t("rfq.form.customIncomplete"));
      return;
    }
    setError(undefined);
    startTransition(async () => {
      const result = await createRfq({
        items: lines.map((line) =>
          line.product
            ? { productId: line.product.id, quantity: line.quantity }
            : { name: line.name, unit: line.unit, description: line.description, quantity: line.quantity },
        ),
        deliveryLocation: String(form.get("deliveryLocation") ?? ""),
        neededBy: String(form.get("neededBy") ?? ""),
      });
      // On success the action redirects, so only errors come back.
      if (result?.error) setError(result.error);
    });
  };

  return (
    <form action={submit} className="space-y-6">
      <Card className="space-y-4 p-5">
        <div>
          <h2 className="font-semibold">{t("rfq.form.addProduct")}</h2>
          <p className="text-sm text-stone-500">{t("rfq.form.searchHint")}</p>
        </div>
        <RfqProductSearch
          excludeIds={lines.flatMap((line) => line.product?.id ?? [])}
          onPick={(product) => setLines((current) => [...current, { key: nextKey.current++, product, quantity: 100 }])}
          onCustom={(name) =>
            setLines((current) => [...current, { key: nextKey.current++, product: null, name, unit: "", description: "", quantity: 1 }])
          }
        />

        {lines.length > 0 && (
          <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {lines.map((line) => (
              <li key={line.key} className="flex flex-wrap items-start gap-3 px-4 py-3">
                {line.product ? (
                  <div className="min-w-48 flex-1">
                    <p className="font-medium">{text(line.product.name)}</p>
                    <p className="text-sm text-stone-500">
                      {text(line.product.unit)} · {line.product.supplierName}
                    </p>
                  </div>
                ) : (
                  <div className="min-w-48 flex-1 space-y-3">
                    <Badge tone="warning">{t("rfq.custom")}</Badge>
                    <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                      <Field label={t("rfq.form.customName")}>
                        <input
                          value={line.name}
                          onChange={(e) => change(line.key, { name: e.target.value })}
                          required
                          maxLength={200}
                          className={inputClass}
                        />
                      </Field>
                      <Field label={t("rfq.form.customUnit")}>
                        <input
                          value={line.unit}
                          onChange={(e) => change(line.key, { unit: e.target.value })}
                          required
                          maxLength={30}
                          autoFocus
                          placeholder={t("rfq.form.customUnitPlaceholder")}
                          className={inputClass}
                        />
                      </Field>
                    </div>
                    <Field label={t("rfq.form.customDescription")}>
                      <textarea
                        value={line.description}
                        onChange={(e) => change(line.key, { description: e.target.value })}
                        maxLength={1000}
                        rows={2}
                        placeholder={t("rfq.form.customDescriptionPlaceholder")}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                )}
                <QuantityInput value={line.quantity} onChange={(quantity) => change(line.key, { quantity })} />
                <button
                  type="button"
                  className={buttonClass("ghost", "sm")}
                  onClick={() => setLines((current) => current.filter((l) => l.key !== line.key))}
                  aria-label={t("cart.remove")}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="grid gap-4 p-5 sm:grid-cols-2">
        <Field label={t("city.label")}>
          <p className="py-2 text-sm font-medium">{cityLabel}</p>
        </Field>
        <Field label={t("rfq.form.location")}>
          <input name="deliveryLocation" required placeholder={t("rfq.form.locationPlaceholder")} className={inputClass} />
        </Field>
        <Field label={t("rfq.form.neededBy")}>
          <input name="neededBy" type="date" required min={tomorrow()} defaultValue={tomorrow()} className={inputClass} />
        </Field>
      </Card>

      {error && <Alert>{error}</Alert>}
      <button disabled={pending} className={buttonClass()}>
        {pending ? t("common.loading") : t("rfq.form.submit")}
      </button>
    </form>
  );
}

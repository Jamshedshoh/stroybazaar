"use client";

import type { Api } from "@stroybazaar/api-client";
import { estimateUnitPrice } from "@stroybazaar/shared";
import { Check, Minus, Plus, ShoppingCart } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { countUnit } from "@/lib/format";
import { useCart } from "./cart";
import { useI18n } from "./i18n-provider";

export function QuantityInput({ value, onChange, max }: {
  value: number;
  onChange: (value: number) => void;
  max?: number;
}) {
  const { t } = useI18n();
  const [empty, setEmpty] = useState(false);
  const clamp = (n: number) => Math.max(1, Math.min(max ?? Infinity, Number.isFinite(n) ? n : 1));
  const stepClass = "grid size-11 place-items-center rounded-lg hover:bg-stone-100 disabled:text-stone-400";
  return (
    <div className="inline-flex items-center rounded-xl border border-stone-300 bg-white">
      <button type="button" className={stepClass} disabled={value <= 1} onClick={() => onChange(clamp(value - 1))} aria-label="−">
        <Minus size={16} />
      </button>
      <input type="number" min={1} max={max} step="any" inputMode="decimal" aria-label={t("product.quantity")}
        value={empty ? "" : value}
        onChange={(event) => {
          setEmpty(event.target.value === "");
          onChange(clamp(event.target.valueAsNumber));
        }}
        onBlur={() => setEmpty(false)}
        className="h-11 w-16 appearance-none sm:w-20 text-center font-semibold tabular-nums [&::-webkit-inner-spin-button]:appearance-none" />
      <button type="button" className={stepClass} disabled={max !== undefined && value >= max} onClick={() => onChange(clamp(value + 1))} aria-label="+">
        <Plus size={16} />
      </button>
    </div>
  );
}

export function AddToCart({ product, servesCity }: { product: Api["Product"]; servesCity: boolean }) {
  const { t, text, money, number, locale } = useI18n();
  const { items, putItem, ready } = useCart();
  const current = items.find((item) => item.productId === product.id)?.quantity ?? 0;
  const [selection, setSelection] = useState<number>();
  const unit = text(product.unit);
  const available = servesCity && product.stock >= 1;
  const quantity = available ? Math.min(selection ?? (current || 1), product.stock) : 1;
  // Apply campaigns after wholesale tiers, matching apps/api/src/pricing.ts.
  function afterDeal(base: number) {
    if (product.deal?.kind === "percent" && product.deal.percent) {
      return Math.round(Math.round(base * 100) * (100 - product.deal.percent) / 100) / 100;
    }
    return Math.min(product.dealPrice ?? base, base);
  }
  const regular = estimateUnitPrice(product, quantity);
  const unitPrice = afterDeal(regular);
  const saved = (product.price - unitPrice) * quantity;
  const matchesCart = current === quantity;
  const tiers = [{ minQty: 1, pricePerUnit: product.price }, ...product.wholesaleTiers];

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-3xl font-bold tracking-tight">{money(unitPrice)}</span>
          <span className="text-sm text-stone-600">{t("product.perUnit", { unit })}</span>
          {saved > 0 && <s className="text-sm text-stone-500">{money(product.price)}</s>}
        </div>
        <p className={"mt-2 text-sm font-medium " + (product.stock > 0 ? "text-emerald-800" : "text-red-700")}>
          {product.stock > 0 ? t("product.inStock", { count: number(product.stock) + " " + countUnit(unit, product.stock, locale) }) : t("product.outOfStock")}
        </p>
      </div>
      {product.wholesaleTiers.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="mb-2 text-sm font-semibold">{t("product.wholesale")}</legend>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(94px,100%),1fr))] gap-2">
            {tiers.map((tier, index) => (
              <button key={index} type="button" disabled={!available || tier.minQty > product.stock}
                aria-pressed={regular === tier.pricePerUnit && quantity >= tier.minQty}
                onClick={() => setSelection(tier.minQty)}
                className="rounded-xl border border-stone-200 px-2 py-2.5 text-left text-[13px] lg:px-3 lg:text-sm hover:border-stone-500 disabled:opacity-65 aria-pressed:border-amber-500 aria-pressed:bg-amber-50 aria-pressed:ring-1 aria-pressed:ring-amber-500">
                <span className="block text-[11px] text-stone-600 lg:text-xs">
                  {index === 0 ? t("product.retail") : t("product.fromQty", { qty: number(tier.minQty), unit: countUnit(unit, tier.minQty, locale, true) })}
                </span>
                <span className="mt-1 block font-semibold">{money(afterDeal(tier.pricePerUnit))}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {available && <>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-4">
          <div className="text-[13px] font-medium sm:text-sm">
            {t("product.quantity")} ({unit})
            {current > 0 && <p className="mt-1 text-xs text-stone-600">{t("product.cartCount", { qty: number(current) })}</p>}
          </div>
          <QuantityInput value={quantity} onChange={setSelection} max={product.stock} />
        </div>
        <div aria-live="polite" aria-atomic className="text-right">
          <p className="text-lg font-bold">{t("product.estimate", { total: money(unitPrice * quantity) })}</p>
          {saved > 0 && <p className="mt-1 text-sm font-medium text-emerald-800">{t("product.saved", { total: money(saved) })}</p>}
        </div>
        {matchesCart ? (
          <Link className="shop-button dark w-full" href="/cart"><Check size={18} />{t("product.cartLink")}</Link>
        ) : (
          <button type="button" className="shop-button primary w-full disabled:opacity-60" disabled={!ready}
            onClick={() => {
              putItem({
                productId: product.id, supplierId: product.supplierId, quantity,
                name: product.name, unit: product.unit, price: product.price,
                wholesaleTiers: product.wholesaleTiers, stock: product.stock,
              });
            }}>
            <ShoppingCart size={18} />{current ? t("product.update") : t("product.addToCart")}
          </button>
        )}
      </>}
    </div>
  );
}

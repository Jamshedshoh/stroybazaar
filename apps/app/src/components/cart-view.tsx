"use client";

import type { Api } from "@stroybazaar/api-client";
import { estimateUnitPrice, priceRange } from "@stroybazaar/shared";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { deliveryWays, placeOrder, priceCart } from "@/lib/actions";
import { QuantityInput } from "./add-to-cart";
import { useCart, type CartItem } from "./cart";
import { CityNotice } from "./city-notice";
import { useI18n } from "./i18n-provider";
import { Alert, ButtonLink, buttonClass, Card, EmptyState, Field, inputClass } from "@stroybazaar/ui";

type Pricing = Api["CartPricing"];
type GroupPricing = Pricing["suppliers"][number];
type Ways = Api["SupplierWays"];

const cartKey = (items: CartItem[]) => items.map((item) => `${item.productId}:${item.quantity}`).join(",");

/**
 * The cart priced by the server, as checkout will charge it: re-asked shortly after quantities
 * change. `current` is null until the prices for the cart as it is now have arrived; `shown` keeps
 * the last answer meanwhile, so the page doesn't flicker.
 */
function useCartPricing(items: CartItem[]) {
  const key = cartKey(items);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [answer, setAnswer] = useState<{ key: string; asked: number; pricing: Pricing } | null>(null);
  const [failed, setFailed] = useState(false);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    const lines = itemsRef.current.map((item) => ({ productId: item.productId, quantity: item.quantity }));
    if (!lines.length) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const pricing = await priceCart(lines);
        if (!stale) {
          setAnswer({ key, asked, pricing });
          setFailed(false);
        }
      } catch {
        if (!stale) setFailed(true);
      }
    }, 250);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, asked]);

  const refresh = useCallback(() => setAsked((n) => n + 1), []);

  // A failed check is asked again every few seconds (each failed retry schedules the next), so a
  // network blip or an API restart doesn't leave the cart unable to order.
  useEffect(() => {
    if (!failed) return;
    const timer = setTimeout(refresh, 4000);
    return () => clearTimeout(timer);
  }, [failed, asked, refresh]);
  // After a refused order (`refresh`), the old answer is no longer current even for the same cart.
  const current = answer?.key === key && answer.asked === asked ? answer.pricing : null;
  return { current, shown: answer?.pricing ?? null, failed, refresh };
}

/** What each supplier in the cart offers in the buyer's city; undefined while asking, null when it can't be said. */
function useWays(supplierIds: string[]) {
  const key = [...new Set(supplierIds)].sort().join(",");
  const [answer, setAnswer] = useState<{ key: string; ways: Ways[] | null }>();
  useEffect(() => {
    if (!key) return;
    let stale = false;
    deliveryWays(key.split(","))
      .catch(() => null)
      .then((ways) => {
        if (!stale) setAnswer({ key, ways });
      });
    return () => {
      stale = true;
    };
  }, [key]);
  return answer?.key === key ? answer.ways : undefined;
}

export function CartView({
  signedIn,
  supplierNames,
  servingSupplierIds,
  cityLabel,
}: {
  signedIn: boolean;
  supplierNames: Record<string, string>;
  /** Suppliers delivering to the buyer's chosen city; other groups can't be ordered. */
  servingSupplierIds: string[];
  cityLabel: string;
}) {
  const { t } = useI18n();
  const { items, ready } = useCart();
  const { current, shown, failed, refresh } = useCartPricing(items);
  const ways = useWays(items.map((item) => item.supplierId));

  if (!ready) return <p className="text-stone-500">{t("common.loading")}</p>;
  if (items.length === 0) {
    return <EmptyState action={<ButtonLink href="/catalog">{t("cart.continue")}</ButtonLink>}>{t("cart.empty")}</EmptyState>;
  }

  const groups = Object.entries(
    items.reduce<Record<string, CartItem[]>>((acc, item) => {
      (acc[item.supplierId] ??= []).push(item);
      return acc;
    }, {}),
  );

  return (
    <div className="space-y-6">
      {groups.length > 1 && <p className="text-sm text-stone-600">{t("cart.oneOrderPerSupplier")}</p>}
      {failed && (
        <Alert tone="warning">
          {t("cart.pricingFailed")}{" "}
          <button type="button" onClick={refresh} className="font-medium underline">
            {t("cart.retry")}
          </button>
        </Alert>
      )}
      {groups.map(([supplierId, groupItems]) => (
        <SupplierOrder
          key={supplierId}
          supplierName={supplierNames[supplierId] ?? supplierId}
          items={groupItems}
          signedIn={signedIn}
          servesCity={servingSupplierIds.includes(supplierId)}
          cityLabel={cityLabel}
          offered={ways && (ways.find((w) => w.supplierId === supplierId) ?? null)}
          shown={shown?.suppliers.find((s) => s.supplierId === supplierId)}
          current={current ? (current.suppliers.find((s) => s.supplierId === supplierId) ?? null) : undefined}
          unavailable={(current ?? shown)?.unavailable ?? []}
          onPricesChanged={refresh}
        />
      ))}
      <p className="text-xs text-stone-500">{t("cart.priceNote")}</p>
    </div>
  );
}

function SupplierOrder({
  supplierName,
  items,
  signedIn,
  servesCity,
  cityLabel,
  offered,
  shown,
  current,
  unavailable,
  onPricesChanged,
}: {
  supplierName: string;
  items: CartItem[];
  signedIn: boolean;
  servesCity: boolean;
  cityLabel: string;
  /** What this supplier offers here; undefined while loading, null when it can't be said. */
  offered: Ways | null | undefined;
  /** The last server prices for this group (maybe for other quantities while new ones load). */
  shown: GroupPricing | undefined;
  /** This group's prices for the cart as it is now; undefined while they load, null if none of its products can be bought. */
  current: GroupPricing | null | undefined;
  unavailable: string[];
  onPricesChanged: () => void;
}) {
  const { t, text, money } = useI18n();
  const { setQuantity, remove } = useCart();
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [picked, setPicked] = useState<Ways["ways"][number]>();
  const [payment, setPayment] = useState<Api["PaymentMethod"]>("cod");
  const way = picked && offered?.ways.includes(picked) ? picked : offered?.ways[0];

  const priced = (productId: string) => shown?.lines.find((line) => line.productId === productId);
  const unitPriceOf = (item: CartItem) => priced(item.productId)?.unitPrice ?? estimateUnitPrice(item, item.quantity);
  const subtotal = current?.total ?? items.reduce((sum, item) => sum + unitPriceOf(item) * item.quantity, 0);
  const saved = (current ?? shown)?.saved ?? 0;
  const gone = items.filter((item) => unavailable.includes(item.productId));
  const canOrder = !!current && gone.length === 0 && way !== undefined;

  const submit = (form: FormData) => {
    if (!current || !way) return;
    setError(undefined);
    startTransition(async () => {
      const result = await placeOrder({
        lines: items.map((item) => ({ productId: item.productId, quantity: item.quantity })),
        paymentMethod: payment,
        way,
        deliveryAddress: way === "pickup" ? "" : String(form.get("deliveryAddress") ?? ""),
        expectedTotal: current.total,
      });
      if (result.pricesChanged) {
        // Keep the cart; show the new prices and let the buyer decide.
        onPricesChanged();
        setError(result.error);
        return;
      }
      if (result.error || !result.orderId) {
        setError(result.error ?? t("common.error"));
        return;
      }
      remove(items.map((item) => item.productId));
      router.push(`/orders/${result.orderId}`);
    });
  };

  return (
    <Card className="overflow-hidden">
      <h2 className="border-b border-stone-200 bg-stone-50 px-5 py-3 font-semibold">
        {t("cart.orderFrom", { supplier: supplierName })}
      </h2>
      <ul className="divide-y divide-stone-100">
        {items.map((item) => {
          const line = priced(item.productId);
          const unitPrice = unitPriceOf(item);
          const dealt = line && line.unitPrice < line.regularUnitPrice;
          return (
            <li key={item.productId} className="flex flex-wrap items-center gap-4 px-5 py-4">
              <div className="min-w-48 flex-1">
                <p className="font-medium">{text(item.name)}</p>
                <p className="text-sm text-stone-500">
                  {dealt && <span className="mr-1 line-through">{money(line.regularUnitPrice)}</span>}
                  <span className={dealt ? "font-medium text-red-700" : undefined}>{money(unitPrice)}</span>{" "}
                  {t("product.perUnit", { unit: text(item.unit) })}
                </p>
                {unavailable.includes(item.productId) && <p className="text-sm text-red-700">{t("cart.unavailable")}</p>}
              </div>
              <QuantityInput value={item.quantity} onChange={(q) => setQuantity(item.productId, q)} max={item.stock} />
              <p className="w-28 text-right font-medium">{money(Math.round(unitPrice * item.quantity * 100) / 100)}</p>
              <button
                type="button"
                onClick={() => remove([item.productId])}
                className={buttonClass("ghost", "sm")}
                aria-label={t("cart.remove")}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="space-y-4 border-t border-stone-200 px-5 py-4">
        <div className="space-y-1">
          <div className="flex justify-between text-lg">
            <span>{t(way === "supplier_priced" ? "checkout.productsTotal" : "cart.subtotal")}</span>
            <span className="text-right font-semibold">
              {money(subtotal)}
              {way === "supplier_priced" && <span className="block text-sm font-normal text-stone-600">{t("checkout.plusDelivery")}</span>}
            </span>
          </div>
          {saved > 0 && (
            <p className="flex justify-between text-sm font-medium text-red-700">
              <span>{t("cart.youSave")}</span>
              <span>{money(saved)}</span>
            </p>
          )}
        </div>
        {!servesCity ? (
          <CityNotice>{t("city.notServed", { city: cityLabel })}</CityNotice>
        ) : signedIn ? (
          <form action={submit} className="grid gap-4 sm:grid-cols-2">
            <Field label={t("city.label")}>
              <p className="py-2 text-sm font-medium">{cityLabel}</p>
            </Field>
            {offered && way ? (
              <>
                <WayChoice offered={offered} way={way} onChange={setPicked} />
                {/* Hidden, not removed: an address typed before trying another way stays. */}
                <div className={way === "pickup" ? "hidden" : undefined}>
                  <Field label={t("cart.address")}>
                    <input name="deliveryAddress" required={way !== "pickup"} placeholder={t("cart.addressPlaceholder")} className={inputClass} />
                  </Field>
                </div>
              </>
            ) : (
              offered !== undefined && (
                <div className="sm:col-span-2">
                  <Alert tone="warning">{t("checkout.way.unknown")}</Alert>
                </div>
              )
            )}
            <Field label={t("cart.payment")} hint={payment === "cod" && (way === "supplier_priced" || way === "pickup") ? t(`checkout.cashNote.${way}`) : undefined}>
              <select name="paymentMethod" className={inputClass} value={payment} onChange={(event) => setPayment(event.target.value === "bank_transfer" ? "bank_transfer" : "cod")}>
                <option value="cod">{t("cart.payment.cod")}</option>
                <option value="bank_transfer">{t("cart.payment.bank_transfer")}</option>
              </select>
            </Field>
            {error && (
              <div className="sm:col-span-2">
                <Alert>{error}</Alert>
              </div>
            )}
            {gone.length > 0 && (
              <div className="sm:col-span-2">
                <Alert tone="warning">{t("cart.removeUnavailable")}</Alert>
              </div>
            )}
            <button disabled={pending || !canOrder} className={`${buttonClass()} sm:col-span-2 sm:justify-self-end`}>
              {pending || current === undefined ? t("common.loading") : t("cart.placeOrder")}
            </button>
          </form>
        ) : (
          <ButtonLink href="/login?next=/cart" className="w-full">
            {t("cart.loginToOrder")}
          </ButtonLink>
        )}
      </div>
    </Card>
  );
}

/** Two choices: pick it up, or let the supplier deliver, free or for a price they add later. */
function WayChoice({ offered, way, onChange }: { offered: Ways; way: Ways["ways"][number]; onChange: (way: Ways["ways"][number]) => void }) {
  const { t, money } = useI18n();
  const range = priceRange(offered.prices.map(({ price }) => price));
  return (
    <fieldset className="space-y-3 sm:col-span-2">
      <legend className="mb-1.5 text-sm font-medium text-stone-700">{t("way.title")}</legend>
      {offered.ways.map((value) => (
        <label key={value} className="flex items-start gap-3 text-sm">
          <input type="radio" name="way" value={value} checked={way === value} onChange={() => onChange(value)} className="mt-1 accent-brand-600" />
          <span className="min-w-0">
            <span className="block font-medium">{t(`checkout.way.${value === "pickup" ? "pickup" : "supplier"}`)}</span>
            {value === "pickup" ? (
              <span className="block text-stone-600">
                {offered.pickup?.address}
                {offered.pickup?.note && ` · ${offered.pickup.note}`}
              </span>
            ) : value === "supplier_priced" ? (
              <>
                <span className="block font-medium text-stone-800">{range ? t("checkout.way.range", { min: money(range.min), max: money(range.max) }) : t("checkout.way.noRange")}</span>
                <span className="block text-stone-600">{t("checkout.way.supplier_pricedHint")}</span>
              </>
            ) : (
              <span className="block text-stone-600">{t("checkout.way.supplierHint")}</span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

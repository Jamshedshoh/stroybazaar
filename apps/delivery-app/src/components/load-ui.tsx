import type { DeliveryApi } from "@stroybazaar/api-client";
import { cityName, type RefreshCheck, type Translator } from "@stroybazaar/shared";
import { Badge, LiveRefresh } from "@stroybazaar/ui";
import type { DriverDictionary } from "@/lib/dictionaries";

type I18n = Translator<DriverDictionary>;
type Load = Pick<DeliveryApi["MyLoad"], "city" | "goods" | "weightKg" | "size" | "price" | "arrangedBy" | "pickupArea" | "dropoffArea" | "readyAt">;

const TONES = { open: "info", assigned: "warning", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;
export function LoadStatusBadge({ status, t }: { status: DeliveryApi["LoadStatus"]; t: I18n["t"] }) {
  return <Badge tone={TONES[status]}>{t(`delivery.status.${status}`)}</Badge>;
}

const ORDER_TONES = { placed: "neutral", confirmed: "info", out_for_delivery: "warning", delivered: "success", confirmed_receipt: "success", cancelled: "neutral" } as const;
export function OrderStatusBadge({ status, t }: { status: DeliveryApi["DriverOrderItem"]["status"]; t: I18n["t"] }) {
  return <Badge tone={ORDER_TONES[status]}>{t(`order.status.${status}`)}</Badge>;
}

export const Phone = ({ number }: { number: string }) => (
  <a href={`tel:${number.replace(/[^\d+]/g, "")}`} className="block font-medium text-brand-700 underline">
    {number}
  </a>
);

export function Goods({ goods, i18n: { text, number } }: { goods: Load["goods"]; i18n: I18n }) {
  return (
    <ul className="text-sm">
      {goods.map((g, i) => (
        <li key={i} className="break-words">
          {text(g.name)} · {number(g.quantity)} {text(g.unit)}
        </li>
      ))}
    </ul>
  );
}

/** What a load is. */
export function LoadSummary({ load, i18n }: { load: Load; i18n: I18n }) {
  const { t, text, money, number, tajikTime, locale } = i18n;
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-semibold break-words">
          {load.pickupArea} → {load.dropoffArea}
          <span className="block text-sm font-normal text-stone-500">{cityName(load.city, locale)}</span>
        </p>
        <p className="text-right text-lg font-semibold whitespace-nowrap">{money(load.price)}</p>
      </div>
      <p className="text-sm font-medium">{t(`delivery.payer.${load.arrangedBy}`)}</p>
      <Goods goods={load.goods} i18n={i18n} />
      <p className="text-sm text-stone-600">
        {t("delivery.kg", { kg: number(load.weightKg) })} · {text(load.size.name)} · {t("delivery.readyAt")}: {tajikTime(load.readyAt)}
      </p>
    </div>
  );
}

/** Orders and loads change by themselves: checked every 20 seconds while the page is in front. */
export function LoadRefresh({ stamp, check, i18n: { t, locale } }: { stamp: string; check: () => Promise<RefreshCheck>; i18n: I18n }) {
  return (
    <LiveRefresh
      stamp={stamp}
      check={check}
      locale={locale}
      intervalMs={20_000}
      labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
    />
  );
}

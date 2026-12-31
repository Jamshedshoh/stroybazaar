import type { DeliveryApi } from "@stroybazaar/api-client";
import { cityName, type RefreshCheck, type Translator } from "@stroybazaar/shared";
import { Badge, ButtonLink, Card, LiveRefresh } from "@stroybazaar/ui";
import type { DriverDictionary } from "@/lib/dictionaries";

type I18n = Translator<DriverDictionary>;
type Load = Pick<DeliveryApi["BoardLoad"], "city" | "goods" | "weightKg" | "size" | "price" | "pickupArea" | "dropoffArea" | "readyAt">;

const TONES = { open: "info", assigned: "warning", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;
export function LoadStatusBadge({ status, t }: { status: DeliveryApi["LoadStatus"]; t: I18n["t"] }) {
  return <Badge tone={TONES[status]}>{t(`delivery.status.${status}`)}</Badge>;
}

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

/** What a load is, on the board and in "My loads". */
export function LoadSummary({ load, i18n }: { load: Load; i18n: I18n }) {
  const { t, text, money, number, tajikTime, locale } = i18n;
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 font-semibold break-words">
          {load.pickupArea} → {load.dropoffArea}
          <span className="block text-sm font-normal text-stone-500">{cityName(load.city, locale)}</span>
        </p>
        <p className="text-lg font-semibold whitespace-nowrap">{money(load.price)}</p>
      </div>
      <Goods goods={load.goods} i18n={i18n} />
      <p className="text-sm text-stone-600">
        {t("delivery.kg", { kg: number(load.weightKg) })} · {text(load.size.name)} · {t("delivery.readyAt")}: {tajikTime(load.readyAt)}
      </p>
    </div>
  );
}

/** Loads change by themselves: checked every 20 seconds while the page is in front. */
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

/** What a driver who isn't approved sees, and what happens next. */
export function DriverState({ driver, t }: { driver: DeliveryApi["Driver"]; t: I18n["t"] }) {
  if (driver.status === "approved") return null;
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold">{t(`state.${driver.status}`)}</h2>
      {driver.statusReason && <p className="text-sm">{t("state.reason", { reason: driver.statusReason })}</p>}
      <p className="text-sm text-stone-600">{t(`state.${driver.status}Body`)}</p>
      {driver.status === "rejected" && <ButtonLink href="/profile">{t("state.fix")}</ButtonLink>}
    </Card>
  );
}

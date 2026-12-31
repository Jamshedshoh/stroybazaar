import type { DeliveryApi } from "@stroybazaar/api-client";
import { cityName, type RefreshCheck, type Translator } from "@stroybazaar/shared";
import { Badge, ButtonLink, Card, LiveRefresh } from "@stroybazaar/ui";
import type { DriverDictionary } from "@/lib/dictionaries";

type I18n = Translator<DriverDictionary>;
type Load = Pick<DeliveryApi["BoardLoad"], "city" | "goods" | "weightKg" | "size" | "price" | "arrangedBy" | "pickupArea" | "dropoffArea" | "readyAt">;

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

const DRIVER_TONES = { pending: "warning", approved: "success", rejected: "danger", suspended: "danger" } as const;
const VEHICLE_TONES = { pending: "warning", passed: "success", failed: "danger", expired: "danger" } as const;

/** What the driver has to know about their vehicle's test. */
function vehicleNews({ status, inPerson, note, validUntil }: DeliveryApi["Driver"]["vehicle"], { t, day }: I18n) {
  if (status === "pending") return inPerson ? (note ? t("state.bring", { note }) : t("state.bringSoon")) : null;
  if (status === "failed") return note && t("state.reason", { reason: note });
  return validUntil && t(status === "passed" ? "delivery.validUntil" : "state.expired", { day: day(validUntil) });
}

/** Where a driver is with the two checks, theirs and the vehicle's, and what to do next. */
export function DriverState({ driver, i18n, fixLink = false }: { driver: DeliveryApi["Driver"]; i18n: I18n; fixLink?: boolean }) {
  const { t } = i18n;
  if (driver.status === "suspended") {
    return (
      <Card className="space-y-3 p-5">
        <h2 className="font-semibold">{t("state.suspended")}</h2>
        {driver.statusReason && <p className="text-sm">{t("state.reason", { reason: driver.statusReason })}</p>}
        <p className="text-sm text-stone-600">{t("state.suspendedBody")}</p>
      </Card>
    );
  }
  const { vehicle } = driver;
  const checks = [
    { label: t("delivery.driver"), tone: DRIVER_TONES[driver.status], state: t(`driverStatus.${driver.status}`), news: driver.statusReason && t("state.reason", { reason: driver.statusReason }) },
    {
      label: t("delivery.vehicle"),
      tone: VEHICLE_TONES[vehicle.status],
      state: t(vehicle.status === "pending" && vehicle.inPerson ? "delivery.vehicleTest.inPerson" : `delivery.vehicleTest.${vehicle.status}`),
      news: vehicleNews(vehicle, i18n),
    },
  ];
  const toFix = driver.status === "rejected" || vehicle.status === "failed" || vehicle.status === "expired";
  return (
    <Card className="space-y-3 p-5">
      <h2 className="font-semibold">{t(driver.canTakeLoads ? "state.ready" : "state.checks")}</h2>
      <ul className="divide-y divide-stone-100">
        {checks.map((check) => (
          <li key={check.label} className="space-y-1 py-2">
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm font-medium">{check.label}</span>
              <Badge tone={check.tone}>{check.state}</Badge>
            </div>
            {check.news && <p className="text-sm break-words text-stone-600">{check.news}</p>}
          </li>
        ))}
      </ul>
      {!driver.canTakeLoads && !toFix && <p className="text-sm text-stone-600">{t("state.checksBody")}</p>}
      {fixLink && toFix && <ButtonLink href="/profile">{t("state.fix")}</ButtonLink>}
    </Card>
  );
}

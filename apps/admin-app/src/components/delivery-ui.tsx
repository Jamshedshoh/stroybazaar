import type { DeliveryApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, cx, PageHeader } from "@stroybazaar/ui";
import Link from "next/link";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>["t"];

export const LOAD_STATUSES: DeliveryApi["LoadStatus"][] = ["open", "assigned", "picked_up", "delivered", "cancelled", "expired"];
export const DRIVER_STATUSES: DeliveryApi["DriverStatus"][] = ["pending", "approved", "rejected", "suspended"];

const LOAD_TONES = { open: "info", assigned: "warning", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;
export function LoadStatusBadge({ status, t }: { status: DeliveryApi["LoadStatus"]; t: T }) {
  return <Badge tone={LOAD_TONES[status]}>{t(`delivery.status.${status}`)}</Badge>;
}

const DRIVER_TONES = { pending: "warning", approved: "success", rejected: "danger", suspended: "danger" } as const;
export function DriverStatusBadge({ status, t }: { status: DeliveryApi["DriverStatus"]; t: T }) {
  return <Badge tone={DRIVER_TONES[status]}>{t(`delivery.driverStatus.${status}`)}</Badge>;
}

export const VEHICLE_STATUSES: DeliveryApi["VehicleTestStatus"][] = ["pending", "passed", "failed", "expired"];
const VEHICLE_TONES = { pending: "warning", passed: "success", failed: "danger", expired: "danger" } as const;
export function VehicleTestBadge({ vehicle: { status, inPerson }, t }: { vehicle: DeliveryApi["Driver"]["vehicle"]; t: T }) {
  return <Badge tone={VEHICLE_TONES[status]}>{t(status === "pending" && inPerson ? "delivery.vehicleTest.inPerson" : `delivery.vehicleTest.${status}`)}</Badge>;
}

export function DriverRecord({ driver, t }: { driver: DeliveryApi["AdminDriver"]; t: T }) {
  return (
    <>
      <span className="block">{driver.rating === null ? t("delivery.newDriver") : t("delivery.rating", { rating: driver.rating, count: driver.ratingCount })}</span>
      <span className="block text-xs text-stone-500">{t("delivery.history", { delivered: driver.delivered, cancelled: driver.cancelled, late: driver.late })}</span>
    </>
  );
}

const TABS = [
  { tab: "loads", href: "/admin/delivery" },
  { tab: "drivers", href: "/admin/delivery/drivers" },
  { tab: "prices", href: "/admin/delivery/prices" },
] as const;

export function DeliveryHeader({ current, t }: { current: (typeof TABS)[number]["tab"]; t: T }) {
  return (
    <>
      <PageHeader title={t("delivery.title")} subtitle={t("delivery.intro")} />
      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-stone-200">
        {TABS.map(({ tab, href }) => (
          <Link
            key={tab}
            href={href}
            aria-current={tab === current ? "page" : undefined}
            className={cx(
              "-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
              tab === current ? "border-brand-500 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-900",
            )}
          >
            {t(`delivery.tab.${tab}`)}
          </Link>
        ))}
      </nav>
    </>
  );
}

export function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-stone-500">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

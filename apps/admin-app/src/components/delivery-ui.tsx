import type { DeliveryApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, cx, PageHeader } from "@stroybazaar/ui";
import Link from "next/link";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>["t"];

export const LOAD_STATUSES: DeliveryApi["LoadStatus"][] = ["open", "assigned", "picked_up", "delivered", "cancelled", "expired"];

const LOAD_TONES = { open: "info", assigned: "warning", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;
export function LoadStatusBadge({ status, t }: { status: DeliveryApi["LoadStatus"]; t: T }) {
  return <Badge tone={LOAD_TONES[status]}>{t(`delivery.status.${status}`)}</Badge>;
}

const TABS = [
  { tab: "prices", href: "/admin/delivery/prices" },
  { tab: "loads", href: "/admin/delivery" },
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

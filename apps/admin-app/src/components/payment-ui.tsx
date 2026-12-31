import type { PaymentApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Alert, Badge, cx, PageHeader } from "@stroybazaar/ui";
import Link from "next/link";
import { getRefundsToDo } from "@/lib/api";
import type { AdminDictionary } from "@/lib/dictionaries";

type T = Translator<AdminDictionary>["t"];

const TONES = { waiting: "warning", paid: "success", failed: "neutral", refund_due: "danger", refunding: "info", refunded: "neutral" } as const;
export function PaymentBadge({ status, t }: { status: PaymentApi["PaymentStatus"]; t: T }) {
  return <Badge tone={TONES[status]}>{t(`pay.status.${status}`)}</Badge>;
}

const OWN_REASONS = ["twice", "place_gone", "amount", "cancelled"] as const;
/** Why money goes back: our own reason in the page's language, or an admin's words. */
export function reasonText(reason: string | null, t: T) {
  const own = OWN_REASONS.find((known) => known === reason);
  return own ? t(`pay.reason.${own}`) : reason;
}

/** What an event says; a refund's is written "<amount> <reason>". */
export function eventNote(note: string, t: T) {
  const refund = /^(\d+\.\d\d) (.+)$/s.exec(note);
  return refund ? `${refund[1]} · ${reasonText(refund[2]!, t)}` : reasonText(note, t);
}

export const Unreachable = ({ t }: { t: T }) => <Alert tone="warning">{t("payments.off")}</Alert>;

const TABS = [
  { tab: "all", href: "/admin/payments" },
  { tab: "refunds", href: "/admin/payments/refunds" },
  { tab: "settings", href: "/admin/payments/settings" },
] as const;

export async function PaymentsHeader({ current, t }: { current: (typeof TABS)[number]["tab"]; t: T }) {
  const refunds = await getRefundsToDo();
  return (
    <>
      <PageHeader title={t("payments.title")} subtitle={t("payments.intro")} />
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
            {t(`payments.tab.${tab}`)}
            {tab === "refunds" && !!refunds && ` (${refunds})`}
          </Link>
        ))}
      </nav>
    </>
  );
}

import type { SupplierApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, cx } from "@stroybazaar/ui";
import Link from "next/link";
import type { SupplierDictionary } from "@/lib/dictionaries";

type T = Translator<SupplierDictionary>["t"];

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 bg-stone-50 text-xs tracking-wide text-stone-500 uppercase">
          <tr>
            {head.map((cell, i) => (
              <th key={i} className="px-4 py-3 font-medium whitespace-nowrap">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cx("px-4 py-3 align-middle", className)}>{children}</td>;
}

export function Stat({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </>
  );
  const className = "block rounded-xl border border-stone-200 bg-white p-5";
  return href ? (
    <Link href={href} className={`${className} transition hover:border-brand-500`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/** A row of links that sets one query parameter, e.g. `?filter=open`. */
export function FilterTabs({
  path,
  param,
  value,
  options,
}: {
  path: string;
  param: string;
  value?: string;
  options: { value?: string; label: string }[];
}) {
  return (
    <nav className="mb-4 flex flex-wrap gap-1">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Link
            key={option.value ?? ""}
            href={option.value ? `${path}?${param}=${option.value}` : path}
            aria-current={active ? "page" : undefined}
            className={cx(
              "rounded-lg px-3 py-1.5 text-sm font-medium",
              active ? "bg-stone-900 text-white" : "text-stone-700 hover:bg-stone-100",
            )}
          >
            {option.label}
          </Link>
        );
      })}
    </nav>
  );
}

export const PAY_TONES = { waiting: "warning", paid: "success", failed: "neutral", refund_due: "info", refunding: "info", refunded: "neutral" } as const;

const ORDER_TONES = {
  placed: "warning",
  confirmed: "info",
  out_for_delivery: "info",
  delivered: "neutral",
  confirmed_receipt: "success",
  cancelled: "neutral",
} as const;
export function OrderStatusBadge({ status, t }: { status: SupplierApi["OrderStatus"]; t: T }) {
  return <Badge tone={ORDER_TONES[status]}>{t(`orderStatus.${status}`)}</Badge>;
}

const RFQ_TONES = { open: "warning", quoted: "info", awarded: "neutral" } as const;
export function RfqStatusBadge({ rfq, t }: { rfq: SupplierApi["RFQ"]; t: T }) {
  if (rfq.status === "awarded" && rfq.myQuote) {
    return rfq.awardedToMe ? (
      <Badge tone="success">{t("rfqs.filter.won")}</Badge>
    ) : (
      <Badge tone="neutral">{t("rfqs.filter.lost")}</Badge>
    );
  }
  return <Badge tone={RFQ_TONES[rfq.status]}>{t(`rfqStatus.${rfq.status}`)}</Badge>;
}

const SUPPLIER_TONES = { pending: "warning", verified: "success", suspended: "danger" } as const;
export function SupplierStatusBadge({ status, t }: { status: SupplierApi["SupplierStatus"]; t: T }) {
  return <Badge tone={SUPPLIER_TONES[status]}>{t(`supplierStatus.${status}`)}</Badge>;
}

export { Stat } from "@stroybazaar/ui";
import type { SupplierApi } from "@stroybazaar/api-client";
import type { Translator } from "@stroybazaar/shared";
import { Badge, cx } from "@stroybazaar/ui";
import Link from "next/link";
import type { SupplierDictionary } from "@/lib/dictionaries";

type T = Translator<SupplierDictionary>["t"];

export function Table({ head, children }: { head: React.ReactNode[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
      <table className="w-full text-left text-sm tabular-nums">
        <thead className="border-b border-stone-200 bg-stone-100 text-xs tracking-wide text-stone-700 uppercase">
          <tr>
            {head.map((cell, i) => (
              <th key={i} className="px-4 py-3 font-medium whitespace-nowrap">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100 [&>tr:hover]:bg-amber-50/60">{children}</tbody>
      </table>
    </div>
  );
}

export function Td({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <td className={cx("px-4 py-4 align-middle", className)}>{children}</td>;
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
              "rounded-xl px-3 py-2.5 text-sm font-semibold",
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

const ORDER_TONES = {
  placed: "warning",
  confirmed: "info",
  out_for_delivery: "info",
  delivered: "neutral",
  confirmed_receipt: "success",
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

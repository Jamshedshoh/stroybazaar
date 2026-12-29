import type { SupplierApi } from "@stroybazaar/api-client";
import { cityName } from "@stroybazaar/shared";
import { Badge, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterTabs, RfqStatusBadge } from "@/components/ui";
import { supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

const FILTERS: SupplierApi["RfqFilter"][] = ["open", "quoted", "won", "lost"];
const isFilter = (value: unknown): value is SupplierApi["RfqFilter"] => FILTERS.includes(value as SupplierApi["RfqFilter"]);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("rfqs.title") };
}

export default async function RfqsPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const { filter: filterParam } = await searchParams;
  const filter = isFilter(filterParam) ? filterParam : undefined;
  const [{ t, text, date, money, locale }, rfqs] = await Promise.all([
    getI18n(),
    unwrap((await supplierApi()).GET("/rfqs", { params: { query: { filter } } })),
  ]);

  return (
    <>
      <PageHeader title={t("rfqs.title")} subtitle={t("rfqs.subtitle")} />
      <FilterTabs
        path="/rfqs"
        param="filter"
        value={filter}
        options={[{ label: t("common.all") }, ...FILTERS.map((value) => ({ value, label: t(`rfqs.filter.${value}`) }))]}
      />
      {rfqs.length === 0 ? (
        <EmptyState>{t("common.empty")}</EmptyState>
      ) : (
        <div className="space-y-3">
          {rfqs.map((rfq) => (
            <Link
              key={rfq.id}
              href={`/rfqs/${rfq.id}`}
              className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-stone-200 bg-white px-5 py-4 transition hover:border-brand-500"
            >
              <div className="min-w-48 flex-1">
                <p className="font-medium break-words">{rfq.items.map((item) => text(item.productName)).join(", ")}</p>
                {rfq.items.some((item) => item.custom) && <Badge tone="warning">{t("rfqs.custom")}</Badge>}
                <p className="text-sm text-stone-500">
                  {cityName(rfq.city, locale)}, {rfq.deliveryLocation} · {t("field.neededBy")}: {date(rfq.neededBy)}
                </p>
              </div>
              <span className="text-sm text-stone-600">
                {rfq.myQuote ? `${t("rfqs.yourQuote")}: ${money(rfq.myQuote.total)}` : t("rfqs.noQuoteYet")}
              </span>
              <span className="text-sm text-stone-500">{t("rfqs.quoteCount", { count: rfq.quoteCount })}</span>
              <RfqStatusBadge rfq={rfq} t={t} />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

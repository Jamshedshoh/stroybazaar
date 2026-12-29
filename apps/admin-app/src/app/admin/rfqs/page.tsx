import { cityName } from "@stroybazaar/shared";
import { Badge, PageHeader } from "@stroybazaar/ui";
import { PenLine } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Pagination, RFQ_STATUSES, RfqStatusBadge, Table, Td } from "@/components/console-ui";
import { ExpandableRow } from "@/components/expandable-row";
import { admin, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("rfqs.title") };
}

type Query = { status?: string; custom?: string; page?: string };

export default async function RfqsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const status = RFQ_STATUSES.find((s) => s === query.status);
  const custom = query.custom === "true" ? ("true" as const) : undefined;
  const page = Math.max(1, Number(query.page) || 1);
  const client = await admin();
  const [{ t, text, money, date, dateTime, number, locale }, rfqs] = await Promise.all([
    getI18n(),
    unwrap(client.GET("/rfqs", { params: { query: { status, custom, page, pageSize: 25 } } })),
  ]);

  return (
    <>
      <PageHeader title={t("rfqs.title")} subtitle={t("rfqs.intro")} />
      <FilterBar t={t}>
        <FilterSelect
          label={t("field.status")}
          name="status"
          value={status}
          allLabel={t("common.all")}
          options={RFQ_STATUSES.map((s) => ({ value: s, label: t(`rfqStatus.${s}`) }))}
        />
        <label className="flex items-center gap-2 py-2 text-sm">
          <input type="checkbox" name="custom" value="true" defaultChecked={!!custom} />
          {t("rfqs.customOnly")}
        </label>
      </FilterBar>
      <Table
        head={["", t("common.created"), t("field.buyer"), t("field.city"), t("rfqs.items"), t("rfqs.quotes"), t("field.status")]}
      >
        {rfqs.items.length === 0 && <EmptyRow colSpan={7} t={t} />}
        {rfqs.items.map((rfq) => {
          const [first, ...others] = rfq.items;
          return (
            <ExpandableRow
              key={rfq.id}
              colSpan={7}
              label={t("rfqs.details")}
              details={
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="space-y-2">
                    <h2 className="font-semibold">{t("rfqs.items")}</h2>
                    <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
                      {rfq.items.map((item, i) => (
                        <li key={i} className="flex justify-between gap-4 px-4 py-2.5">
                          <div className="min-w-0 space-y-1 break-words">
                            <p>{text(item.name)}</p>
                            {item.custom && <Badge tone="warning">{t("rfqs.custom")}</Badge>}
                            {item.description && <p className="whitespace-pre-line text-stone-500">{item.description}</p>}
                          </div>
                          <span className="font-medium whitespace-nowrap">
                            {number(item.quantity)} {text(item.unit)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-stone-500">
                      {t("common.created")}: {dateTime(rfq.createdAt)} · {t("rfqs.neededBy")}: {date(rfq.neededBy)}
                    </p>
                    {rfq.buyerName && (
                      <p className="text-stone-500">
                        {t("field.buyer")}: {rfq.buyerName}, {rfq.buyerPhone}
                      </p>
                    )}
                    <p className="break-words text-stone-500">
                      {t("rfqs.site")}: {cityName(rfq.city, locale)}, {rfq.deliveryLocation}
                    </p>
                  </section>
                  <section className="space-y-2">
                    <h2 className="font-semibold">{t("rfqs.quotes")}</h2>
                    {rfq.quotes.length === 0 ? (
                      <p className="text-stone-500">{t("rfqs.noQuotes")}</p>
                    ) : (
                      <ul className="divide-y divide-stone-100 rounded-lg border border-stone-200 bg-white">
                        {rfq.quotes.map((quote) => (
                          <li key={quote.id} className="flex items-center justify-between gap-4 px-4 py-2.5">
                            <span className="flex min-w-0 flex-wrap items-center gap-2 break-words">
                              <Link href={`/admin/suppliers/${quote.supplierId}`} className="hover:underline">
                                {quote.supplierName}
                              </Link>
                              {quote.awarded && <Badge tone="success">{t("rfqs.accepted")}</Badge>}
                            </span>
                            <span className="whitespace-nowrap">
                              <span className="font-medium">{money(quote.total)}</span>
                              <span className="text-stone-500"> · {t("rfqs.days", { days: quote.deliveryDays })}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              }
            >
              <Td className="whitespace-nowrap text-stone-500">{date(rfq.createdAt)}</Td>
              <Td className="whitespace-nowrap">
                <Link href={`/admin/users/${rfq.buyerId}`} className="hover:underline" title={rfq.buyerPhone}>
                  {rfq.buyerName ?? rfq.buyerPhone}
                </Link>
              </Td>
              <Td className="whitespace-nowrap">{cityName(rfq.city, locale)}</Td>
              <Td>
                <div className="flex items-center gap-2 whitespace-nowrap">
                  <span className="max-w-44 truncate">{first && text(first.name)}</span>
                  {others.length > 0 && <span className="text-stone-500">+{others.length}</span>}
                  {rfq.items.some((item) => item.custom) && (
                    <span title={t("rfqs.custom")} className="text-amber-600">
                      <PenLine className="h-4 w-4" aria-hidden />
                      <span className="sr-only">{t("rfqs.custom")}</span>
                    </span>
                  )}
                </div>
              </Td>
              <Td>{rfq.quotes.length}</Td>
              <Td className="whitespace-nowrap">
                <RfqStatusBadge status={rfq.status} t={t} />
              </Td>
            </ExpandableRow>
          );
        })}
      </Table>
      <Pagination page={rfqs.page} pageSize={rfqs.pageSize} total={rfqs.total} path="/admin/rfqs" query={{ status, custom }} t={t} />
    </>
  );
}

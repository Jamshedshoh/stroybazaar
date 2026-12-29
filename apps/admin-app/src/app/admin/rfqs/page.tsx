import { cityName } from "@stroybazaar/shared";
import { Badge, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Pagination, RFQ_STATUSES, RfqStatusBadge, Table, Td } from "@/components/console-ui";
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
        head={[t("common.created"), t("field.buyer"), t("rfqs.site"), t("rfqs.neededBy"), t("rfqs.items"), t("rfqs.quotes"), t("field.status")]}
      >
        {rfqs.items.length === 0 && <EmptyRow colSpan={7} t={t} />}
        {rfqs.items.map((rfq) => (
          <tr key={rfq.id} className="align-top">
            <Td className="whitespace-nowrap text-stone-500">{dateTime(rfq.createdAt)}</Td>
            <Td className="whitespace-nowrap">
              <Link href={`/admin/users/${rfq.buyerId}`} className="hover:underline">
                {rfq.buyerName && <span className="block font-medium">{rfq.buyerName}</span>}
                {rfq.buyerPhone}
              </Link>
            </Td>
            <Td>
              <span className="block font-medium">{cityName(rfq.city, locale)}</span>
              <span className="text-stone-500">{rfq.deliveryLocation}</span>
            </Td>
            <Td className="whitespace-nowrap">{date(rfq.neededBy)}</Td>
            <Td>
              <ul className="min-w-64 space-y-2">
                {rfq.items.map((item, i) => (
                  <li key={i}>
                    <span className="break-words">{text(item.name)}</span> · {number(item.quantity)} {text(item.unit)}
                    {item.custom && (
                      <span className="ml-2">
                        <Badge tone="warning">{t("rfqs.custom")}</Badge>
                      </span>
                    )}
                    {item.description && <p className="text-xs break-words whitespace-pre-line text-stone-500">{item.description}</p>}
                  </li>
                ))}
              </ul>
            </Td>
            <Td>
              {rfq.quotes.length === 0 ? (
                <span className="text-stone-500">{t("rfqs.noQuotes")}</span>
              ) : (
                <ul className="space-y-1">
                  {rfq.quotes.map((quote) => (
                    <li key={quote.id} className="whitespace-nowrap">
                      <Link href={`/admin/suppliers/${quote.supplierId}`} className="hover:underline">
                        {quote.supplierName}
                      </Link>{" "}
                      · {money(quote.total)} · {t("rfqs.days", { days: quote.deliveryDays })}
                      {quote.awarded && (
                        <span className="ml-2">
                          <Badge tone="success">{t("rfqs.accepted")}</Badge>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Td>
            <Td>
              <RfqStatusBadge status={rfq.status} t={t} />
            </Td>
          </tr>
        ))}
      </Table>
      <Pagination page={rfqs.page} pageSize={rfqs.pageSize} total={rfqs.total} path="/admin/rfqs" query={{ status, custom }} t={t} />
    </>
  );
}

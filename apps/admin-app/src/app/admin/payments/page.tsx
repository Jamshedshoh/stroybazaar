import { buttonClass, Field, inputClass } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyRow, FilterBar, FilterSelect, Pagination, Table, Td } from "@/components/console-ui";
import { PaymentBadge, PaymentsHeader, Unreachable } from "@/components/payment-ui";
import { admin, payments, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { PAYMENT_KINDS, PAYMENT_STATUSES, paymentFilters, type PaymentQuery } from "@/lib/payment-filters";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.title") };
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<PaymentQuery> }) {
  const query = await searchParams;
  const filters = paymentFilters(query);
  const page = Math.max(1, Math.floor(Number(query.page)) || 1);
  const [{ t, money, dateTime }, list, suppliers] = await Promise.all([
    getI18n(),
    unwrap((await payments()).GET("/admin/payments", { params: { query: { ...filters, page } } })).catch((error: unknown) => (console.error(error), null)),
    unwrap((await admin()).GET("/suppliers", { params: { query: { pageSize: 100 } } })),
  ]);
  const chosen = Object.entries(filters).filter((entry): entry is [string, string] => !!entry[1]);
  // A supplier beyond the first page, chosen from their own page.
  const options = suppliers.items.map((s) => ({ value: s.id, label: s.name }));
  const other = filters.supplierId && !options.some((o) => o.value === filters.supplierId) ? filters.supplierId : null;
  if (other) options.push({ value: other, label: list?.items[0]?.supplier.name ?? other });

  return (
    <>
      <PaymentsHeader current="all" t={t} />
      {!list ? (
        <Unreachable t={t} />
      ) : (
        <>
          <FilterBar t={t}>
            <FilterSelect label={t("field.status")} name="status" value={filters.status} allLabel={t("common.all")} options={PAYMENT_STATUSES.map((s) => ({ value: s, label: t(`pay.status.${s}`) }))} />
            <FilterSelect label={t("payments.what")} name="kind" value={filters.kind} allLabel={t("common.all")} options={PAYMENT_KINDS.map((k) => ({ value: k, label: t(`pay.kind.${k}`) }))} />
            <FilterSelect label={t("field.supplier")} name="supplierId" value={filters.supplierId} allLabel={t("common.all")} options={options} />
            <Field label={t("common.from")}>
              <input name="from" type="date" defaultValue={filters.from} className={inputClass} />
            </Field>
            <Field label={t("common.to")}>
              <input name="to" type="date" defaultValue={filters.to} className={inputClass} />
            </Field>
          </FilterBar>
          <div className="mb-3 flex justify-end">
            <a href={`/admin/payments/export?${new URLSearchParams(chosen)}`} download className={buttonClass("secondary", "sm")}>
              {t("payments.csv")}
            </a>
          </div>
          <Table head={[t("payments.date"), t("field.supplier"), t("payments.what"), t("payments.amount"), t("payments.method"), t("field.status")]}>
            {list.items.length === 0 && <EmptyRow colSpan={6} t={t} />}
            {list.items.map((p) => (
              <tr key={p.id}>
                <Td className="whitespace-nowrap">
                  <Link href={`/admin/payments/${p.id}`} className="font-medium text-amber-700 hover:underline">
                    {dateTime(p.createdAt)}
                  </Link>
                </Td>
                <Td>{p.supplier.name}</Td>
                <Td>{t(`pay.kind.${p.kind}`)}</Td>
                <Td className="font-medium whitespace-nowrap">{money(p.amount)}</Td>
                <Td>{t(`pay.method.${p.method}`)}</Td>
                <Td>
                  <PaymentBadge status={p.status} t={t} />
                </Td>
              </tr>
            ))}
          </Table>
          <Pagination page={list.page} pageSize={list.pageSize} total={list.total} path="/admin/payments" query={filters} t={t} />
        </>
      )}
    </>
  );
}

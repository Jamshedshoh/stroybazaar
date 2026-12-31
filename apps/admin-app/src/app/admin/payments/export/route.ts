import type { PaymentApi } from "@stroybazaar/api-client";
import { tajikInput, tajikToday, toCsv } from "@stroybazaar/shared";
import { getViewer, payments, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { paymentFilters } from "@/lib/payment-filters";

const PAGE = 500;

/** The list with its filters as a file for the accountant, times as in Tajikistan. payment-api checks who asks. */
export async function GET(request: Request) {
  if ((await getViewer())?.role !== "admin") return new Response(null, { status: 404 });
  const filters = paymentFilters(Object.fromEntries(new URL(request.url).searchParams));
  const { t } = await getI18n();
  const client = await payments();
  // By id: a payment started meanwhile moves the others one place down, onto the next page.
  const all = new Map<string, PaymentApi["AdminPayment"]>();
  try {
    for (let page = 1; ; page++) {
      const { items, total } = await unwrap(client.GET("/admin/payments", { params: { query: { ...filters, page, pageSize: PAGE } } }));
      for (const item of items) all.set(item.id, item);
      if (items.length === 0 || page * PAGE >= total) break;
    }
  } catch (error) {
    console.error(error);
    return new Response(t("payments.off"), { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
  const time = (value: string | null) => (value ? tajikInput(value).replace("T", " ") : null);
  const head = [t("payments.date"), t("payments.paidAt"), t("field.supplier"), t("payments.payer"), t("payments.what"), t("payments.amount"), t("payments.method"), t("field.status"),
    t("payments.refundAmount"), t("payments.refundedAt"), t("payments.reference"), t("payments.order"), t("payments.transaction")];
  const rows = [...all.values()].map((p) => [
    time(p.createdAt), time(p.paidAt), p.supplier.name, p.payer?.phone ?? null, t(`pay.kind.${p.kind}`), p.amount, t(`pay.method.${p.method}`), t(`pay.status.${p.status}`),
    p.refundAmount, time(p.refundedAt), p.refundReference, p.orderNo, p.transactionId,
  ]);
  return new Response(toCsv([head, ...rows]), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payments-${tajikToday()}.csv"`, "Cache-Control": "private, no-store" },
  });
}

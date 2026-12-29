import { cityName, estimateUnitPrice, startingTotal } from "@stroybazaar/shared";
import { Alert, Badge, Card, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { RfqStatusBadge } from "@/components/ui";
import { submitQuote } from "@/lib/actions";
import { requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("rfqs.title") };
}

export default async function RfqPage({ params }: { params: Promise<{ rfqId: string }> }) {
  const { rfqId } = await params;
  const client = await supplierApi();
  const { data: rfq, response } = await client.GET("/rfqs/{rfqId}", { params: { path: { rfqId } } });
  if (response.status === 404) notFound();
  if (!rfq) throw new Error(`supplier-api GET /rfqs/${rfqId} failed with ${response.status}`);
  const [{ t, text, money, number, date, locale }, { supplier }, products] = await Promise.all([
    getI18n(),
    requireSupplier(),
    unwrap(client.GET("/products")),
  ]);

  const mine = rfq.myQuote;
  const byId = new Map(products.map((p) => [p.id, p]));
  // A starting point for the quote, from this supplier's own catalog prices where they list the item.
  const estimate = rfq.items.reduce((sum, item) => {
    const product = byId.get(item.productId);
    return product ? sum + estimateUnitPrice(product, item.quantity) * item.quantity : sum;
  }, 0);

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/rfqs" className="text-sm text-stone-600 hover:underline">
        ← {t("rfqs.title")}
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{rfq.deliveryLocation}</h1>
        <RfqStatusBadge rfq={rfq} t={t} />
      </div>
      <p className="text-stone-600">
        {t("field.city")}: {cityName(rfq.city, locale)} · {t("field.neededBy")}: {date(rfq.neededBy)} · {t("rfqs.quoteCount", { count: rfq.quoteCount })}
      </p>

      <Card className="overflow-hidden">
        <ul className="divide-y divide-stone-100">
          {rfq.items.map((item, i) => (
            <li key={i} className="flex justify-between gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 space-y-1 break-words">
                <p>{text(item.productName)}</p>
                {item.custom && <Badge tone="warning">{t("rfqs.custom")}</Badge>}
                {item.description && <p className="whitespace-pre-line text-stone-500">{item.description}</p>}
              </div>
              <span className="font-medium whitespace-nowrap">
                {number(item.quantity)} {text(item.unit)}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {mine ? (
        <Card className="space-y-2 p-6">
          <h2 className="font-semibold">{t("rfqs.yourQuote")}</h2>
          <p className="text-xl font-semibold">{money(mine.total)}</p>
          <p className="text-sm text-stone-600">
            {t("rfqs.deliveryDays")}: {mine.deliveryDays}
          </p>
          {text(mine.note) && <p className="text-sm text-stone-600">{text(mine.note)}</p>}
          {rfq.status === "awarded" &&
            (rfq.awardedToMe ? (
              <Alert tone="success">{t("rfqs.awardedToYou")}</Alert>
            ) : (
              <Alert tone="warning">{t("rfqs.awardedOther")}</Alert>
            ))}
        </Card>
      ) : rfq.status === "awarded" ? (
        <Alert tone="warning">{t("rfqs.closed")}</Alert>
      ) : supplier.status !== "verified" ? (
        <Alert tone="warning">{t("rfqs.notVerified")}</Alert>
      ) : (
        <Card className="p-6">
          <h2 className="mb-1 font-semibold">{t("rfqs.quoteTitle")}</h2>
          {estimate > 0 && (
            <p className="mb-4 text-sm text-stone-500">
              {t("rfqs.catalogEstimate", { total: money(estimate) })}
              {rfq.items.some((item) => item.custom) && ` ${t("rfqs.estimatePartial")}`}
            </p>
          )}
          <ActionForm action={submitQuote} className="space-y-4" successMessage={false}>
            <input type="hidden" name="rfqId" value={rfq.id} />
            <input type="hidden" name="supplierId" value={supplier.id} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("rfqs.total")}>
                <input
                  name="total"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  defaultValue={startingTotal(estimate, rfq.items) ?? undefined}
                  className={inputClass}
                />
              </Field>
              <Field label={t("rfqs.deliveryDays")}>
                <input name="deliveryDays" type="number" min="0" required defaultValue={1} className={inputClass} />
              </Field>
            </div>
            <Field label={t("rfqs.note")}>
              <textarea name="note" rows={2} className={inputClass} />
            </Field>
            <SubmitButton>{t("rfqs.submit")}</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </div>
  );
}

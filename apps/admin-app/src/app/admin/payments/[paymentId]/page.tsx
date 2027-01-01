import { ApiRequestError, type PaymentApi } from "@stroybazaar/api-client";
import { paymentErrorText } from "@stroybazaar/shared";
import { Alert, Card, Field, inputClass, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Detail } from "@/components/delivery-ui";
import { eventNote, PaymentBadge, reasonText, Unreachable } from "@/components/payment-ui";
import { refundPayment } from "@/lib/actions";
import { payments, unwrap } from "@/lib/api";
import type { AdminDictionary } from "@/lib/dictionaries";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.title") };
}

async function load(paymentId: string): Promise<PaymentApi["AdminPaymentDetails"] | null> {
  try {
    return await unwrap((await payments()).GET("/admin/payments/{paymentId}", { params: { path: { paymentId } } }));
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    console.error(error);
    return null;
  }
}

const EVENTS = ["opened", "paid", "failed", "refund_due", "refunding", "by_hand", "sending", "refunded", "twice_back", "told"];

export default async function PaymentPage({ params, searchParams }: { params: Promise<{ paymentId: string }>; searchParams: Promise<{ notice?: string | string[] }> }) {
  const [{ t, locale, money, dateTime }, payment, { notice }] = await Promise.all([getI18n(), load((await params).paymentId), searchParams]);
  const warning = notice === "ALREADY_REFUNDED" || notice === "REFUNDED_TWICE" ? paymentErrorText(notice, locale) : null;
  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/payments" className="text-sm text-stone-600 hover:underline">
        ← {t("payments.tab.all")}
      </Link>
      {warning && <Alert tone="warning">{warning}</Alert>}
      {!payment ? (
        <Unreachable t={t} />
      ) : (
        <>
          <PageHeader title={`${t(`pay.kind.${payment.kind}`)} · ${money(payment.amount)}`} action={<PaymentBadge status={payment.status} t={t} />} />
          <Card className="p-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <Detail label={t("field.supplier")}>
                <Link href={`/admin/suppliers/${payment.supplier.id}`} className="hover:underline">
                  {payment.supplier.name}
                </Link>
              </Detail>
              <Detail label={t("payments.payer")}>{payment.payer ? [payment.payer.name, payment.payer.phone].filter(Boolean).join(", ") : "—"}</Detail>
              <Detail label={t("payments.method")}>{t(`pay.method.${payment.method}`)}</Detail>
              <Detail label={t("payments.paidAt")}>{payment.paidAt ? dateTime(payment.paidAt) : "—"}</Detail>
              <Detail label={t("payments.order")}>
                <span className="break-all">{payment.orderNo}</span>
              </Detail>
              <Detail label={t("payments.transaction")}>{payment.transactionId ?? "—"}</Detail>
              {payment.refundAmount !== null && (
                <>
                  <Detail label={t("payments.refundAmount")}>
                    {money(payment.refundAmount)}
                    {payment.refundByHand && ` · ${t("payments.byHand")}`}
                  </Detail>
                  <Detail label={t("payments.reason")}>{reasonText(payment.refundReason, t) ?? "—"}</Detail>
                </>
              )}
              {payment.refundedAt && <Detail label={t("payments.refundedAt")}>{dateTime(payment.refundedAt)}</Detail>}
              {payment.refundReference && <Detail label={t("payments.reference")}>{payment.refundReference}</Detail>}
            </dl>
            {payment.status === "refund_due" && payment.refundByHand && (
              <Link href="/admin/payments/refunds" className="mt-4 inline-block text-sm font-medium text-amber-700 hover:underline">
                {t("payments.tab.refunds")} →
              </Link>
            )}
          </Card>
          <Card className="p-6">
            <h2 className="mb-3 font-semibold">{t("payments.history")}</h2>
            <ul className="space-y-2 text-sm">
              {payment.events.map((e, i) => (
                <li key={i}>
                  <span className="text-stone-500">{dateTime(e.createdAt)}</span> {EVENTS.includes(e.kind) ? t(`payments.event.${e.kind}` as keyof AdminDictionary) : e.kind}
                  {e.note && <span className="text-stone-600"> · {eventNote(e.note, t)}</span>}
                  {e.actor && <span className="text-stone-600"> · {e.actor.name ?? e.actor.phone}</span>}
                </li>
              ))}
            </ul>
          </Card>
          {payment.status === "paid" && (
            <Card className="space-y-3 p-6">
              <h2 className="font-semibold">{t("payments.refund")}</h2>
              <p className="text-sm text-stone-600">{t("payments.refundHint")}</p>
              <ActionForm action={refundPayment} successMessage={false} keepInput className="space-y-3">
                <input type="hidden" name="paymentId" value={payment.id} />
                <div className="flex flex-wrap items-end gap-3">
                  <Field label={t("payments.amount")}>
                    <input name="amount" type="number" min="0.01" max={payment.amount} step="0.01" required defaultValue={payment.amount} className={`${inputClass} w-36`} />
                  </Field>
                  <div className="min-w-64 flex-1">
                    <Field label={t("payments.reason")}>
                      <input name="reason" required maxLength={500} className={inputClass} />
                    </Field>
                  </div>
                </div>
                <SubmitButton variant="danger">{t("payments.refund")}</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

import { Card, EmptyState, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { PaymentsHeader, reasonText, Unreachable } from "@/components/payment-ui";
import { refundedByHand, startRefundByHand } from "@/lib/actions";
import { payments, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.tab.refunds") };
}

export default async function RefundsPage() {
  const [{ t, money, dateTime }, list] = await Promise.all([
    getI18n(),
    unwrap((await payments()).GET("/admin/payments", { params: { query: { todo: "refunds", pageSize: 500 } } })).catch((error: unknown) => (console.error(error), null)),
  ]);
  return (
    <>
      <PaymentsHeader current="refunds" t={t} />
      {!list ? (
        <Unreachable t={t} />
      ) : list.items.length === 0 ? (
        <EmptyState>{t("payments.refundsNone")}</EmptyState>
      ) : (
        <div className="space-y-4">
          <p className="max-w-3xl text-sm text-stone-600">{t("payments.refundsHint")}</p>
          {list.items.map((p) => (
            <Card key={p.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="text-sm">
                  <p className="text-lg font-semibold">{money(p.refundAmount ?? p.amount)}</p>
                  <p>
                    {p.supplier.name} · {p.payer?.name && `${p.payer.name}, `}
                    {p.payer?.phone ?? "—"}
                  </p>
                  <p className="text-stone-600">
                    {t(`pay.kind.${p.kind}`)} · {t(`pay.method.${p.method}`)} · {money(p.amount)} · {dateTime(p.paidAt ?? p.createdAt)}
                  </p>
                  <p className="text-stone-600">{reasonText(p.refundReason, t)}</p>
                </div>
                <Link href={`/admin/payments/${p.id}`} className="text-sm font-medium text-amber-700 hover:underline">
                  {t("payments.history")}
                </Link>
              </div>
              {p.sending ? (
                <ActionForm action={refundedByHand} successMessage={false} keepInput className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="paymentId" value={p.id} />
                  <Field label={t("payments.reference")}>
                    <input name="reference" required maxLength={100} autoComplete="off" className={inputClass} />
                  </Field>
                  <SubmitButton>{t("payments.sent")}</SubmitButton>
                  <p className="w-full text-sm text-stone-600">{t("payments.sendingBy", { name: p.sending.by?.name ?? p.sending.by?.phone ?? "—", time: dateTime(p.sending.at) })}</p>
                </ActionForm>
              ) : (
                <ActionForm action={startRefundByHand} successMessage={false}>
                  <input type="hidden" name="paymentId" value={p.id} />
                  <SubmitButton>{t("payments.startSending")}</SubmitButton>
                </ActionForm>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

import type { PaymentApi } from "@stroybazaar/api-client";
import { Alert, Badge, Card, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { PayBox } from "@/components/pay-box";
import { PAY_TONES, Table, Td } from "@/components/ui";
import { getAssistantOffer, getPayments, requireSupplier } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.title") };
}

/** What the supplier has of the assistant now. */
function offerText(offer: PaymentApi["PremiumOffer"], { t, date }: Awaited<ReturnType<typeof getI18n>>) {
  if (offer.state === "trial_ready") return t("pass.trialReady", { days: offer.trialDays });
  if (offer.state === "none" || !offer.endsAt) return t("pass.none");
  return t(offer.hasPass ? "pass.pass" : "pass.trial", { date: date(offer.endsAt) });
}

export default async function PaymentsPage() {
  const { supplier } = await requireSupplier("/payments");
  const [i18n, offer, payments] = await Promise.all([getI18n(), getAssistantOffer(), getPayments()]);
  const { t, money, date } = i18n;
  return (
    <div className="space-y-8">
      <PageHeader title={t("payments.title")} subtitle={t("payments.intro")} />
      {!payments && <Alert tone="warning">{t("pay.off")}</Alert>}
      {offer && offer.state !== "open" && (
        <Card className="space-y-3 p-5">
          <h2 className="text-lg font-semibold">{t("pass.title")}</h2>
          <p className="text-sm font-medium">{offerText(offer, i18n)}</p>
          {offer.limitReached && <Alert tone="warning">{t("pass.limitReached")}</Alert>}
          {offer.onSale && (
            <>
              <p className="text-sm text-stone-600">
                {t("pass.buy", { price: money(offer.price) })} {offer.endsAt && t("pass.extend")}
              </p>
              <PayBox supplierId={supplier.id} amount={offer.price} />
            </>
          )}
        </Card>
      )}
      {payments && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">{t("payments.history")}</h2>
          {payments.length === 0 ? (
            <EmptyState>{t("pay.none")}</EmptyState>
          ) : (
            <Table head={[t("payments.date"), t("payments.what"), t("payments.amount"), t("payments.method"), t("payments.status")]}>
              {payments.map((p) => (
                <tr key={p.id}>
                  <Td className="whitespace-nowrap">
                    <Link href={`/payments/${p.id}`} className="text-brand-700 hover:underline">
                      {date(p.createdAt)}
                    </Link>
                  </Td>
                  <Td>{t(`pay.kind.${p.kind}`)}</Td>
                  <Td className="whitespace-nowrap">{money(p.amount)}</Td>
                  <Td>{t(`pay.method.${p.method}`)}</Td>
                  <Td>
                    <Badge tone={PAY_TONES[p.status]}>{t(`pay.status.${p.status}`)}</Badge>
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </section>
      )}
    </div>
  );
}

import { ApiRequestError, type PaymentApi } from "@stroybazaar/api-client";
import { Alert, Badge, ButtonLink, Card, LiveRefresh, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PAY_TONES } from "@/components/ui";
import { checkPayment } from "@/lib/actions";
import { paymentApi, requireSupplier, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("payments.title") };
}

/** The payment; null when payment-api can't say. */
async function load(paymentId: string): Promise<PaymentApi["Payment"] | null> {
  try {
    return await unwrap((await paymentApi()).GET("/supplier/payments/{paymentId}", { params: { path: { paymentId } } }));
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) notFound();
    console.error(error);
    return null;
  }
}

const CHECK_MS = 5_000;

/** Where Alif sends people back to. Coming here proves nothing: the page shows what payment-api knows, and follows it. */
export default async function PaymentPage({ params }: { params: Promise<{ paymentId: string }> }) {
  const { paymentId } = await params;
  const { supplier } = await requireSupplier(`/payments/${paymentId}`);
  const { t, money, dateTime, locale } = await getI18n();
  const payment = await load(paymentId);
  const back = payment?.kind === "booking" ? { href: `/spots#${payment.bookingId}`, label: t("payments.toSpots") } : { href: "/payments", label: t("payments.toPasses") };
  const refund = payment && money(payment.refundAmount ?? payment.amount);
  return (
    <>
      <Link href="/payments" className="text-sm text-brand-700 hover:underline">
        ← {t("payments.back")}
      </Link>
      <PageHeader title={payment?.status === "waiting" ? t("payments.checking") : t("payments.title")} />
      {!payment ? (
        <Alert tone="warning">{t("pay.off")}</Alert>
      ) : (
        <Card className="max-w-xl space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {t(`pay.kind.${payment.kind}`)} · {money(payment.amount)}
            </p>
            <Badge tone={PAY_TONES[payment.status]}>{t(`pay.status.${payment.status}`)}</Badge>
          </div>
          <p className="text-sm text-stone-500">
            {t(`pay.method.${payment.method}`)} · {dateTime(payment.paidAt ?? payment.createdAt)}
          </p>
          {payment.status === "waiting" && <p className="text-sm">{t("payments.checkingHint")}</p>}
          {payment.status === "paid" && <Alert tone="success">{t(payment.kind === "booking" ? "payments.paidBooking" : "payments.paidPass")}</Alert>}
          {payment.status === "failed" && <Alert>{t("payments.failed")}</Alert>}
          {(payment.status === "refund_due" || payment.status === "refunding" || payment.status === "refunded") && (
            <Alert tone="warning">
              {t(payment.status === "refunded" ? "pay.backDone" : "pay.back", { amount: refund! })} {payment.refundReason && t(`pay.reason.${payment.refundReason}`)}
            </Alert>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink href={back.href} size="sm">
              {payment.status === "waiting" || payment.status === "failed" ? t("payments.goPay") : back.label}
            </ButtonLink>
            {/* A declined payment, or a refund, may still change. */}
            {payment.status !== "paid" && payment.status !== "refunded" && (
              <LiveRefresh
                stamp={payment.status}
                check={checkPayment.bind(null, supplier.id, payment.id)}
                locale={locale}
                intervalMs={payment.status === "waiting" ? CHECK_MS : undefined}
                labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
              />
            )}
          </div>
        </Card>
      )}
    </>
  );
}

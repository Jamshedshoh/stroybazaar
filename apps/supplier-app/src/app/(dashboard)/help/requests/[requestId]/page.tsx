import { requestStamp } from "@stroybazaar/shared";
import { Card, LiveRefresh, PageHeader, RequestReplyForm, RequestStatus, RequestThread } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { helpApi, requireSupplier, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";
import { addMessage, checkMyRequest } from "../actions";

type Params = { params: Promise<{ requestId: string }> };

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("requests.title") };
}

/** One of the supplier's requests and its messages; opening it marks StroyBazaar's replies read. */
export default async function RequestPage({ params }: Params) {
  const { requestId } = await params;
  const { supplier } = await requireSupplier(`/help/requests/${requestId}`);
  const [{ t, locale }, result] = await Promise.all([
    getI18n(),
    (await helpApi()).GET("/supplier/requests/{requestId}", { params: { path: { requestId } } }),
  ]);
  if (result.response.status === 404) notFound();
  const request = await unwrap(Promise.resolve(result));
  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <Link href="/help/requests" className="text-sm text-stone-500 hover:text-stone-900">
          ← {t("requests.back")}
        </Link>
        <PageHeader
          title={t("requests.number", { number: request.number })}
          subtitle={t(`requests.topic.${request.topic}`)}
          action={
            <div className="flex items-center gap-2">
              <LiveRefresh
                stamp={requestStamp(request)}
                check={checkMyRequest.bind(null, supplier.id, request.id)}
                locale={locale}
                labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
              />
              <RequestStatus status={request.status} t={t} />
            </div>
          }
        />
        {request.order && (
          <Link href="/orders" className="text-sm text-brand-700 hover:underline">
            {t("requests.order", { id: shortId(request.order.id) })}
          </Link>
        )}
      </div>
      <RequestThread request={request} locale={locale} t={t} />
      <Card className="space-y-3 p-5">
        {request.status === "closed" && <p className="text-sm text-stone-500">{t("requests.closedNote")}</p>}
        <RequestReplyForm
          action={addMessage}
          hidden={{ requestId: request.id, supplierId: supplier.id }}
          labels={{ text: t("requests.reply"), send: t("requests.send") }}
        />
      </Card>
    </div>
  );
}

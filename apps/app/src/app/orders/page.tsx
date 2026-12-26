import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { OrderStatusBadge } from "@/components/status";
import { Badge, ButtonLink, EmptyState, PageHeader } from "@stroybazaar/ui";
import { api, getSupplierNames, requireViewer, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("orders.title") };
}

export default async function OrdersPage() {
  await requireViewer("/orders");
  const [i18n, orders, supplierNames] = await Promise.all([
    getI18n(),
    unwrap((await api()).GET("/orders")),
    getSupplierNames(),
  ]);
  const { t, money, date, text } = i18n;

  return (
    <>
      <PageHeader title={t("orders.title")} />
      {orders.length === 0 ? (
        <EmptyState action={<ButtonLink href="/catalog">{t("home.browse")}</ButtonLink>}>{t("orders.empty")}</EmptyState>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <div
              key={order.id}
              className="relative flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-stone-200 bg-white px-5 py-4 transition hover:border-brand-500"
            >
              <div className="min-w-40 flex-1">
                <Link href={`/orders/${order.id}`} className="font-medium after:absolute after:inset-0">
                  {t("orders.order", { id: shortId(order.id) })}
                </Link>
                <p className="line-clamp-2 text-sm text-stone-700">{order.lines.map((line) => text(line.productName)).join(" · ")}</p>
                <p className="text-sm text-stone-500">
                  {supplierNames.get(order.supplierId)} · {t("orders.placedOn", { date: date(order.createdAt) })}
                </p>
              </div>
              <OrderStatusBadge status={order.status} i18n={i18n} />
              <p className="w-32 text-right font-semibold">{money(order.total)}</p>
              {order.canReview && (
                <ButtonLink className="relative" href={`/orders/${order.id}#review`}>
                  <Star aria-hidden className="h-4 w-4" /> {t("orders.review.leave")}
                </ButtonLink>
              )}
              {order.hasReview && <Badge tone="success">{t("orders.review.reviewed")}</Badge>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

import { cityName } from "@stroybazaar/shared";
import { Badge, Card, EmptyState, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { LoadRefresh, OrderStatusBadge } from "@/components/load-ui";
import { checkOrders } from "@/lib/actions";
import { delivery, getTracking, requireDriver, stampOf, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("orders.title") };
}

/** The orders suppliers gave this driver: what to do first, then what is done. */
export default async function OrdersPage() {
  const me = await requireDriver("/orders");
  const [i18n, orders, tracking] = await Promise.all([getI18n(), unwrap((await delivery()).GET("/driver/orders")), getTracking()]);
  // Worth saying only when there is a choice.
  const several = orders.filter((order) => order.status === "out_for_delivery").length > 1;
  const { t, locale } = i18n;

  return (
    <>
      <PageHeader title={t("orders.title")} action={<LoadRefresh stamp={stampOf([orders, tracking && [...tracking]])} check={checkOrders} i18n={i18n} />} />
      {me.suppliers.length === 0 ? (
        <Card className="mb-6 space-y-2 p-5">
          <h2 className="font-semibold">{t("orders.noSupplier")}</h2>
          <p className="text-sm text-stone-600">{t("orders.askSupplier", { phone: me.phone })}</p>
        </Card>
      ) : (
        <p className="mb-6 text-sm text-stone-600">{t("orders.suppliers", { names: me.suppliers.map((supplier) => supplier.name).join(", ") })}</p>
      )}
      {me.suppliers.length > 0 && orders.length === 0 && <EmptyState>{t("orders.none")}</EmptyState>}
      <div className="space-y-8">
        {(["todo", "done"] as const).map((group) => {
          const items = orders.filter((order) => (order.next !== null) === (group === "todo"));
          if (items.length === 0) return null;
          return (
            <section key={group} className="space-y-3">
              <h2 className="font-semibold">{t(`orders.${group}`)}</h2>
              {items.map((order) => (
                <Link key={order.id} href={`/orders/${order.id}`} className="block rounded-xl hover:ring-2 hover:ring-brand-500">
                  <Card className="flex items-start justify-between gap-3 p-5">
                    <div className="min-w-0">
                      <p className="font-semibold break-words">{order.deliveryAddress ? `${order.deliveryAddress}, ${cityName(order.city, locale)}` : cityName(order.city, locale)}</p>
                      <p className="text-sm text-stone-600">{t("orders.from", { supplier: order.supplier.name })}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <OrderStatusBadge status={order.status} t={t} />
                      {several && tracking?.get(order.id)?.isNext && <Badge tone="success">{t("track.isNext")}</Badge>}
                    </div>
                  </Card>
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </>
  );
}

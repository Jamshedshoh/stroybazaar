import { cityName } from "@stroybazaar/shared";
import { Alert, Card, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Goods, LoadRefresh, OrderStatusBadge, Phone } from "@/components/load-ui";
import { checkOrder, orderDelivered, orderPickedUp } from "@/lib/actions";
import { delivery, requireDriver, stampOf } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("orders.title") };
}

export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  await requireDriver(`/orders/${orderId}`);
  const { data: order, response } = await (await delivery()).GET("/driver/orders/{orderId}", { params: { path: { orderId } } });
  if (response.status === 404) notFound();
  if (!order) throw new Error(`delivery-api GET /driver/orders failed with ${response.status}`);
  const i18n = await getI18n();
  const { t, money, locale } = i18n;
  const step = order.next && { "picked-up": { action: orderPickedUp, label: t("order.pickedUp") }, delivered: { action: orderDelivered, label: t("order.delivered") } }[order.next];
  // Hidden a day after the delivery.
  const hidden = order.deliveryAddress === null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/orders" className="text-sm text-stone-600 hover:underline">
          ← {t("orders.title")}
        </Link>
        <LoadRefresh stamp={stampOf(order)} check={checkOrder.bind(null, orderId)} i18n={i18n} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">{t("orders.from", { supplier: order.supplier.name })}</h1>
        <OrderStatusBadge status={order.status} t={t} />
      </div>
      {order.next && (
        <Alert tone="warning">
          {order.collect === null ? (
            t("order.collectNothing")
          ) : (
            <>
              <strong className="block text-base">{t("order.collect", { amount: money(order.collect), supplier: order.supplier.name })}</strong>
              {t("order.collectHint")}
            </>
          )}
        </Alert>
      )}

      <Card className="divide-y divide-stone-100 text-sm">
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("delivery.pickup")}</h2>
          <p className="text-base font-medium break-words">{hidden ? t("load.hidden") : (order.pickup?.address ?? t("order.noPickup"))}</p>
          {order.pickup?.note && <p className="rounded-lg bg-stone-50 p-3 break-words whitespace-pre-line">{order.pickup.note}</p>}
          <p>
            {t("load.supplier")}: {order.supplier.name}
          </p>
          {order.supplier.phones.map((phone) => (
            <Phone key={phone} number={phone} />
          ))}
        </section>
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("delivery.dropoff")}</h2>
          <p className="text-base font-medium break-words">{hidden ? t("load.hidden") : `${order.deliveryAddress}, ${cityName(order.city, locale)}`}</p>
          {order.buyer.name && (
            <p>
              {t("load.buyer")}: {order.buyer.name}
            </p>
          )}
          {order.buyer.phone && <Phone number={order.buyer.phone} />}
        </section>
        <section className="space-y-1 p-5">
          <h2 className="text-stone-500">{t("load.goods")}</h2>
          <Goods goods={order.goods} i18n={i18n} />
        </section>
      </Card>

      {step && (
        <ActionForm key={order.status} action={step.action} className="space-y-3">
          <input type="hidden" name="orderId" value={order.id} />
          <SubmitButton className="w-full py-3 text-base">{step.label}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

import { cityName, tajikClock } from "@stroybazaar/shared";
import { Alert, ArrivalChoice, Card, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Goods, LoadRefresh, OrderStatusBadge, Phone } from "@/components/load-ui";
import { checkOrder, makeNext, orderDelivered, orderPickedUp, saveArrival } from "@/lib/actions";
import { delivery, getTracking, requireDriver, stampOf } from "@/lib/api";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("orders.title") };
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ orderId: string }>; searchParams: Promise<{ time?: string }> }) {
  const { orderId } = await params;
  await requireDriver(`/orders/${orderId}`);
  const [{ data: order, response }, allTracking, { time }] = await Promise.all([(await delivery()).GET("/driver/orders/{orderId}", { params: { path: { orderId } } }), getTracking(), searchParams]);
  if (response.status === 404) notFound();
  if (!order) throw new Error(`delivery-api GET /driver/orders failed with ${response.status}`);
  const i18n = await getI18n();
  const tracking = allTracking?.get(orderId);
  const { t, money, locale } = i18n;
  const step = order.next && { "picked-up": { action: orderPickedUp, label: t("order.pickedUp") }, delivered: { action: orderDelivered, label: t("order.delivered") } }[order.next];
  // Hidden a day after the delivery.
  const hidden = order.deliveryAddress === null;

  const timeForm = (
    <ActionForm key={tracking?.arriveAt} action={saveArrival} className="mt-3 space-y-3">
      <input type="hidden" name="orderId" value={order.id} />
      <ArrivalChoice locale={locale} />
      <SubmitButton variant="secondary">{t("track.timeSave")}</SubmitButton>
    </ActionForm>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/orders" className="text-sm text-stone-600 hover:underline">
          ← {t("orders.title")}
        </Link>
        <LoadRefresh stamp={stampOf([order, tracking])} check={checkOrder.bind(null, orderId, tracking)} i18n={i18n} />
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

      {order.next === "delivered" && time === "unsaved" && <Alert tone="warning">{t("track.timeNotSaved")}</Alert>}
      {order.next === "delivered" && tracking && (
        <div className="space-y-3">
          {tracking.isNext ? (
            tracking.on && <p className="text-sm text-stone-600">{t("track.isNextHint")}</p>
          ) : (
            <ActionForm action={makeNext}>
              <input type="hidden" name="orderId" value={order.id} />
              <SubmitButton variant="secondary" className="w-full">
                {t("track.makeNext")}
              </SubmitButton>
            </ActionForm>
          )}
          {tracking.on && (
            <Card className="space-y-3 p-5 text-sm">
              <p className="font-medium">{tracking.arriveAt ? t("track.youArrive", { time: tajikClock(tracking.arriveAt, locale) }) : t("track.driverTime")}</p>
              {/* Worked out from the road: a time given now wouldn't be shown. */}
              {tracking.byRoad ? null : tracking.arriveAt ? (
                <details>
                  <summary className="cursor-pointer text-brand-700">{t("track.timeChange")}</summary>
                  {timeForm}
                </details>
              ) : (
                timeForm
              )}
            </Card>
          )}
        </div>
      )}

      {step && (
        <ActionForm key={order.status} action={step.action} className="space-y-3">
          <input type="hidden" name="orderId" value={order.id} />
          {order.next === "picked-up" && tracking?.on && (
            <div className="space-y-2">
              <p className="font-medium">{t("track.driverTime")}</p>
              <ArrivalChoice locale={locale} optional />
              <p className="text-sm text-stone-600">
                {t("track.driverTimeHint")} {t("track.driverTimeOptional")}
              </p>
            </div>
          )}
          <SubmitButton className="w-full py-3 text-base">{step.label}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

import { cityName } from "@stroybazaar/shared";
import { Alert, Card, PageHeader } from "@stroybazaar/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { OrderStatusBadge } from "@/components/console-ui";
import { Detail } from "@/components/delivery-ui";
import { admin } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("field.order") };
}

/** One order as support needs it: what it costs, who brings it, and what happened to its delivery. */
export default async function OrderPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const { data: order, response } = await (await admin()).GET("/orders/{orderId}", { params: { path: { orderId } } });
  if (response.status === 404) notFound();
  if (!order) throw new Error(`admin-api GET /orders/{orderId} failed with ${response.status}`);
  const { t, text, money, number, dateTime, tajikTime, locale } = await getI18n();
  const { ownDriver, driverPickup, delivery, cancelled } = order;

  return (
    <div className="max-w-3xl space-y-6">
      <Link href="/admin/orders" className="text-sm text-stone-600 hover:underline">
        ← {t("orders.title")}
      </Link>
      <PageHeader title={`${t("field.order")} #${shortId(order.id)}`} subtitle={`${order.supplierName} · ${dateTime(order.createdAt)}`} action={<OrderStatusBadge status={order.status} t={t} />} />
      {cancelled && (
        <Alert tone="warning">
          {t(`cancel.by.${cancelled.by}`)}
          {cancelled.reason && `: ${cancelled.reason}`}
        </Alert>
      )}

      <Card className="space-y-5 p-6">
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <Detail label={t("field.buyer")}>{[order.buyerName, order.buyerPhone].filter(Boolean).join(" · ")}</Detail>
          <Detail label={t("field.payment")}>{t(`payment.${order.paymentMethod}`)}</Detail>
          <Detail label={t("way.title")}>{t(`way.${order.way}`)}</Detail>
          <Detail label={t(order.way === "pickup" ? "way.pickupAddress" : "orders.address")}>
            {order.deliveryAddress}, {cityName(order.city, locale)}
          </Detail>
          {ownDriver && <Detail label={t("delivery.driver")}>{[ownDriver.name, ownDriver.phone, ownDriver.vehicle, ownDriver.plate].join(" · ")}</Detail>}
          {driverPickup && <Detail label={t("delivery.pickup")}>{[driverPickup.address, driverPickup.note].filter(Boolean).join(", ")}</Detail>}
          {order.loadId && (
            <Detail label={t("delivery.load")}>
              <Link href={`/admin/delivery/loads/${order.loadId}`} className="text-amber-700 hover:underline">
                #{shortId(order.loadId)}
              </Link>
            </Detail>
          )}
        </dl>
        <ul className="divide-y divide-stone-100 border-t border-stone-100 text-sm">
          {order.lines.map((line, i) => (
            <li key={i} className="flex justify-between gap-3 py-2">
              <span>
                {text(line.productName)} · {number(line.quantity)} {text(line.unit)} × {money(line.unitPrice)}
              </span>
              <span>{money(line.quantity * line.unitPrice)}</span>
            </li>
          ))}
          {delivery && (
            <li className="flex justify-between gap-3 py-2">
              <span>
                {t("price.delivery")} · {t(`orders.price.${delivery.state}`)}
              </span>
              <span>{delivery.price === null ? "—" : money(delivery.price)}</span>
            </li>
          )}
          <li className="flex justify-between gap-3 py-2 font-semibold">
            <span>{t("price.final")}</span>
            <span>{money(order.finalTotal)}</span>
          </li>
        </ul>
      </Card>

      <Card className="space-y-3 p-6">
        <h2 className="font-semibold">{t("delivery.steps")}</h2>
        {order.events.length === 0 && <p className="text-sm text-stone-500">{t("orders.noEvents")}</p>}
        <ol className="divide-y divide-stone-100 text-sm">
          {order.events.map((event, i) => (
            <li key={i} className="py-2">
              <span className="font-medium">
                {t(`orders.event.${event.kind}`)}
                {event.amount !== null && `: ${money(event.amount)}`}
              </span>
              <span className="block text-stone-500">{[tajikTime(event.at), event.actorName].filter(Boolean).join(" · ")}</span>
              {event.note && <span className="block">{event.kind === "way_changed" && event.note in WAYS ? t(WAYS[event.note as keyof typeof WAYS]) : event.note}</span>}
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

const WAYS = { supplier: "way.supplier", supplier_priced: "way.supplier_priced", pickup: "way.pickup" } as const;

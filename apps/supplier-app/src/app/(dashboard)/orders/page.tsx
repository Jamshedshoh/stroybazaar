import type { SupplierApi } from "@stroybazaar/api-client";
import { cityName } from "@stroybazaar/shared";
import { Alert, Badge, Card, EmptyState, PageHeader, SubmitButton } from "@stroybazaar/ui";
import type { Metadata } from "next";
import { ActionForm } from "@/components/action-form";
import { DeliveryCard, hasDeliveryCard, isUnderWay } from "@/components/delivery-card";
import { FilterTabs, OrderStatusBadge } from "@/components/ui";
import { advanceOrder } from "@/lib/actions";
import { getDeliveries, getDeliverySettings, getOwnDrivers, getTracking, requireSupplier, supplierApi, unwrap } from "@/lib/api";
import { shortId } from "@/lib/format";
import { getI18n } from "@/lib/i18n";

const STATUSES: SupplierApi["OrderStatus"][] = ["placed", "confirmed", "out_for_delivery", "delivered", "confirmed_receipt", "cancelled"];
const isStatus = (value: unknown): value is SupplierApi["OrderStatus"] =>
  STATUSES.includes(value as SupplierApi["OrderStatus"]);

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t("orders.title") };
}

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: statusParam } = await searchParams;
  const status = isStatus(statusParam) ? statusParam : undefined;
  const { supplier } = await requireSupplier("/orders");
  const [{ t, text, money, number, dateTime, date, locale }, orders] = await Promise.all([
    getI18n(),
    unwrap((await supplierApi()).GET("/orders", { params: { query: { status } } })),
  ]);

  const [loads, drivers, settings, tracking] = await Promise.all([
    getDeliveries(orders.filter((order) => order.hasDelivery).map((order) => order.id)),
    getOwnDrivers(),
    getDeliverySettings(),
    getTracking(orders.filter(isUnderWay).map((order) => order.id)),
  ]);

  return (
    <>
      <PageHeader title={t("orders.title")} />
      <FilterTabs
        path="/orders"
        param="status"
        value={status}
        options={[{ label: t("common.all") }, ...STATUSES.map((value) => ({ value, label: t(`orderStatus.${value}`) }))]}
      />
      {orders.length === 0 ? (
        <EmptyState>{t("common.empty")}</EmptyState>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id} className="space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono text-sm font-medium">#{shortId(order.id)}</span>
                <OrderStatusBadge status={order.status} t={t} />
                <span className="text-sm text-stone-500">{dateTime(order.createdAt)}</span>
                <span className="ml-auto text-lg font-semibold">{money(order.finalTotal)}</span>
              </div>
              <ul className="text-sm text-stone-700">
                {order.lines.map((line) => (
                  <li key={line.productId}>
                    {text(line.productName)} · {number(line.quantity)} {text(line.unit)} × {money(line.unitPrice)}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-stone-600">
                {order.way === "pickup" ? `${t("way.pickupAddress")}: ${order.pickup?.address}` : `${t("field.address")}: ${order.deliveryAddress}`}, {cityName(order.city, locale)} · {t(`payment.${order.paymentMethod}`)}
                {order.way !== "supplier" && (
                  <span className="ml-2 inline-block">
                    <Badge tone="info">{t(`way.${order.way}`)}</Badge>
                  </span>
                )}
              </p>
              {order.cancelled && (
                <Alert tone="warning">
                  {t(`cancel.by.${order.cancelled.by}`)}
                  {order.cancelled.reason && `: ${order.cancelled.reason}`}
                </Alert>
              )}
              {order.nextStatus ? (
                <ActionForm action={advanceOrder} className="space-y-2" successMessage={false}>
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="supplierId" value={supplier.id} />
                  <input type="hidden" name="status" value={order.nextStatus} />
                  <SubmitButton size="sm">{order.way === "pickup" && order.nextStatus === "delivered" ? t("orders.handedOver") : t(`orders.advance.${order.nextStatus}`)}</SubmitButton>
                </ActionForm>
              ) : order.status === "delivered" ? (
                <p className="text-sm text-stone-500">{t("orders.waitingBuyer")}</p>
              ) : (
                order.receiptConfirmedAt && (
                  <p className="text-sm text-stone-500">{t("orders.receivedAt", { date: date(order.receiptConfirmedAt) })}</p>
                )
              )}
              {hasDeliveryCard(order) && <DeliveryCard order={order} load={loads?.get(order.id)} tracking={tracking?.get(order.id) ?? null} drivers={drivers} settings={settings} supplierId={supplier.id} />}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

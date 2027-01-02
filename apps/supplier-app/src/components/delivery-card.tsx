import type { DeliveryApi, SupplierApi, TrackerApi } from "@stroybazaar/api-client";
import { Alert, Badge, Field, inputClass, LiveRefresh, SubmitButton } from "@stroybazaar/ui";
import Link from "next/link";
import { cancelOrder, checkOrder, dropDriver, markReady, sendOwnDriver, takeOver } from "@/lib/actions";
import { orderStamp } from "@/lib/format";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { PriceForm } from "./price-form";
import { TrackingCard } from "./tracking-card";

type I18n = Awaited<ReturnType<typeof getI18n>>;
type Order = SupplierApi["Order"];
type Settings = DeliveryApi["DeliverySettings"] | null;
type OwnDrivers = DeliveryApi["SavedOwnDriver"][] | null;
type OldLoad = DeliveryApi["SupplierLoad"];

const TONES = { needs_price: "warning", waiting_buyer: "info", declined: "warning", accepted: "success" } as const;

/** Accepted and not delivered yet: what its buyer may follow. */
export const isUnderWay = ({ status }: Order) => status === "confirmed" || status === "out_for_delivery";

/** Whether there is anything to show or do about how this order gets to its buyer. */
export const hasDeliveryCard = (order: Order) => isUnderWay(order) || (order.delivery !== null && (order.status !== "cancelled" || order.delivery.price !== null)) || order.ownDriver !== null || order.hasDelivery;

/**
 * How an order gets to its buyer: the delivery price, who brings it, or the pickup. `drivers`, `settings` and `tracking` are null when
 * delivery-api or tracker-api can't say; the order itself still shows.
 */
export async function DeliveryCard({ order, load, tracking, drivers, settings, supplierId }: { order: Order; load: OldLoad | undefined; tracking: TrackerApi["Tracking"] | null; drivers: OwnDrivers; settings: Settings; supplierId: string }) {
  const i18n = await getI18n();
  const { t, locale } = i18n;
  const props = { order, supplierId, settings, i18n };
  const hasOldDriver = load?.status === "assigned" || load?.status === "picked_up";
  const waits = order.delivery?.state === "waiting_buyer" || order.ownDriver !== null || hasOldDriver || tracking?.on;

  return (
    <section className="space-y-4 rounded-lg border border-stone-200 bg-stone-50 p-4">
      <h3 className="text-sm font-semibold">{t("delivery.title")}</h3>
      {!settings && <Alert tone="warning">{t("delivery.unavailable")}</Alert>}
      {order.delivery && <Price {...props} delivery={order.delivery} />}
      {order.way === "pickup" && <Pickup {...props} />}
      {load ? <LoadOfBefore load={load} supplierId={supplierId} i18n={i18n} /> : <OwnDriver {...props} drivers={drivers} />}
      {isUnderWay(order) && tracking?.canTrack && <TrackingCard orderId={order.id} supplierId={supplierId} tracking={tracking} />}
      {order.canTakeOver && <TakeOver {...props} />}
      {order.canCancel && <Cancel {...props} />}
      {waits && isUnderWay(order) && (
        <LiveRefresh
          stamp={orderStamp(order, tracking)}
          check={checkOrder.bind(null, supplierId, order.id, tracking)}
          locale={locale}
          labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
        />
      )}
    </section>
  );
}

type Part = { order: Order; supplierId: string; settings: Settings; i18n: I18n };

const Ids = ({ order, supplierId }: { order: Order; supplierId: string }) => (
  <>
    <input type="hidden" name="orderId" value={order.id} />
    <input type="hidden" name="supplierId" value={supplierId} />
  </>
);

function Price({ order, supplierId, settings, delivery, i18n: { t, money } }: Part & { delivery: NonNullable<Order["delivery"]> }) {
  const range = settings?.ranges.find((row) => row.city === order.city) ?? null;
  const form = <PriceForm key={delivery.price} orderId={order.id} supplierId={supplierId} products={order.total} range={range} price={delivery.price} />;
  return (
    <div className="space-y-3">
      {order.status !== "cancelled" && (
        <Alert tone={TONES[delivery.state]}>{t(`price.state.${delivery.state}`)}</Alert>
      )}
      {delivery.overdue && <Alert tone="warning">{t("price.overdue")}</Alert>}
      {delivery.price !== null && (
        <p className="text-sm text-stone-700">
          {t("price.products")} {money(order.total)} + {t("price.delivery")} {money(delivery.price)} = <span className="font-semibold">{money(order.finalTotal)}</span>
        </p>
      )}
      {delivery.declineNote && (
        <p className="text-sm">
          {t("price.buyerNote")}: <span className="whitespace-pre-line">{delivery.declineNote}</span>
        </p>
      )}
      {order.status !== "cancelled" && (delivery.state === "needs_price" || delivery.state === "declined") && form}
      {order.status !== "cancelled" && delivery.state === "waiting_buyer" && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">{t("price.change")}</summary>
          <div className="mt-3">{form}</div>
        </details>
      )}
    </div>
  );
}

/** Who brings the order: shown while one is named, and chosen until it is collected. */
function OwnDriver({ order, supplierId, settings, drivers, i18n: { t } }: Part & { drivers: OwnDrivers }) {
  const sent = order.ownDriver;
  const place = order.driverPickup ?? settings?.pickups.find((row) => row.city === order.city);
  return (
    <>
      {sent && (
        <div className="text-sm">
          <p>
            {t("ownDrivers.sent")}: <span className="font-medium">{sent.name}</span> ·{" "}
            <a href={`tel:${sent.phone}`} className="text-brand-700 underline">
              {sent.phone}
            </a>{" "}
            · {sent.vehicle} · {sent.plate}
          </p>
          {order.driverPickup && (
            <p className="text-stone-600">
              {t("ownDrivers.pickup")}: {order.driverPickup.address}
              {order.driverPickup.note && `, ${order.driverPickup.note}`}
            </p>
          )}
        </div>
      )}
      {order.canNameDriver && drivers && (
        <div className="space-y-2">
          {drivers.length > 0 && (
            <ActionForm key={JSON.stringify([order.ownDriverId, order.driverPickup])} action={sendOwnDriver} className="space-y-3" successMessage={false} keepInput>
              <Ids order={order} supplierId={supplierId} />
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t("ownDrivers.send")}>
                  <select name="ownDriverId" defaultValue={order.ownDriverId ?? ""} className={inputClass}>
                    <option value="">{t("ownDrivers.nobody")}</option>
                    {drivers.map((driver) => (
                      <option key={driver.id} value={driver.id}>
                        {driver.name}, {driver.vehicle}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("ownDrivers.pickup")}>
                  <input name="pickupAddress" maxLength={300} defaultValue={place?.address} className={inputClass} />
                </Field>
                <Field label={t("ownDrivers.pickupNote")}>
                  <input name="pickupNote" maxLength={500} defaultValue={place?.note ?? ""} className={inputClass} />
                </Field>
              </div>
              <SubmitButton size="sm" variant="secondary">
                {t("ownDrivers.save")}
              </SubmitButton>
            </ActionForm>
          )}
          <Link href="/delivery" className="inline-block text-sm text-brand-700 underline">
            {t("ownDrivers.add")}
          </Link>
        </div>
      )}
    </>
  );
}

function Pickup({ order, supplierId, i18n: { t, tajikTime } }: Part) {
  if (order.pickup?.readyAt) return <p className="text-sm">{t("way.readySince", { time: tajikTime(order.pickup.readyAt) })}</p>;
  if (order.status !== "confirmed") return null;
  return (
    <ActionForm action={markReady} className="space-y-1" successMessage={false}>
      <Ids order={order} supplierId={supplierId} />
      <SubmitButton size="sm">{t("pickup.ready")}</SubmitButton>
      <p className="text-xs text-stone-500">{t("pickup.readyHint")}</p>
    </ActionForm>
  );
}

function TakeOver({ order, supplierId, i18n: { t } }: Part) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("takeOver.open")}</summary>
      <ActionForm action={takeOver} className="mt-3 space-y-3" successMessage={false} keepInput>
        <Ids order={order} supplierId={supplierId} />
        <p className="text-sm text-stone-600">{t("takeOver.hint")}</p>
        {!order.deliveryAddress && (
          <Field label={t("field.address")}>
            <input name="deliveryAddress" required maxLength={500} className={inputClass} />
          </Field>
        )}
        <SubmitButton size="sm" variant="secondary">
          {t("takeOver.open")}
        </SubmitButton>
      </ActionForm>
    </details>
  );
}

function Cancel({ order, supplierId, i18n: { t } }: Part) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium">{t("cancel.open")}</summary>
      <ActionForm action={cancelOrder} className="mt-3 space-y-3" successMessage={false} keepInput>
        <Ids order={order} supplierId={supplierId} />
        <p className="text-sm text-stone-600">{t("cancel.hint")}</p>
        <Field label={t("cancel.reason")}>
          <input name="reason" required maxLength={500} className={inputClass} />
        </Field>
        <SubmitButton size="sm" variant="secondary">
          {t("cancel.open")}
        </SubmitButton>
      </ActionForm>
    </details>
  );
}

/** A driver from the load board of before who has, or had, the order. */
function LoadOfBefore({ load, supplierId, i18n: { t, text, tajikTime } }: { load: OldLoad; supplierId: string; i18n: I18n }) {
  return (
    <div className="space-y-2 text-sm">
      {load.status !== "open" && <Badge tone="info">{t(`delivery.status.${load.status}`)}</Badge>}
      {load.driver && (
        <p>
          <span className="font-medium">{load.driver.name}</span> ·{" "}
          <a href={`tel:${load.driver.phone}`} className="text-brand-700 underline">
            {load.driver.phone}
          </a>{" "}
          · {text(load.driver.vehicle)} · {load.driver.plate}
        </p>
      )}
      {load.status === "assigned" && load.arriveAt && (
        <p>
          {t("delivery.arriveAt")}: {tajikTime(load.arriveAt)}
        </p>
      )}
      {load.canDrop && (
        <ActionForm action={dropDriver} className="space-y-1" successMessage={false}>
          <input type="hidden" name="supplierId" value={supplierId} />
          <input type="hidden" name="loadId" value={load.id} />
          <SubmitButton size="sm" variant="secondary">
            {t("delivery.drop")}
          </SubmitButton>
          <p className="text-xs text-stone-500">{t("delivery.dropHint")}</p>
        </ActionForm>
      )}
    </div>
  );
}

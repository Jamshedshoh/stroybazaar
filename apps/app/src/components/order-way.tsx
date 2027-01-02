import type { Api, TrackerApi } from "@stroybazaar/api-client";
import { Badge, Card, Field, inputClass, LiveRefresh, SubmitButton } from "@stroybazaar/ui";
import { changeWay, checkOrder } from "@/lib/actions";
import { getDeliveryWays } from "@/lib/api";
import { orderStamp } from "@/lib/format";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";
import { DeliveryStatus, DriverDetails } from "./delivery-status";

type Order = Api["Order"];

const ACTIVE = ["placed", "confirmed", "out_for_delivery"];

/** How the order gets to the buyer: who brings it or where to pick it up, and changing it while that is possible. */
export async function OrderWay({ order, tracking }: { order: Order; tracking: TrackerApi["Tracking"] | null }) {
  const { t, tajikTime, locale } = await getI18n();
  const others = await otherWays(order);
  const title = { supplier: "checkout.way.supplier", supplier_priced: "checkout.way.supplier", pickup: "checkout.way.pickup", buyer_driver: "way.buyer_driver" } as const;

  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t(title[order.way])}</h2>
        {order.pickup?.readyAt && order.status === "confirmed" && <Badge tone="success">{t("way.ready")}</Badge>}
      </div>

      {order.ownDriver && (
        <div>
          <p className="text-stone-500">{t("way.ownDriver")}</p>
          <DriverDetails name={order.ownDriver.name} phone={order.ownDriver.phone} vehicle={order.ownDriver.vehicle} plate={order.ownDriver.plate} />
        </div>
      )}
      {order.pickup && (
        <>
          {order.pickup.note && <p>{order.pickup.note}</p>}
          {order.status === "confirmed" && <p>{order.pickup.readyAt ? t("way.readySince", { time: tajikTime(order.pickup.readyAt) }) : t("way.waitReady")}</p>}
        </>
      )}
      {order.hasDelivery && <DeliveryStatus orderId={order.id} />}

      {others.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-brand-700">{t("way.change")}</summary>
          <ActionForm key={order.way} action={changeWay} className="mt-3 space-y-3">
            <input type="hidden" name="orderId" value={order.id} />
            {others.map((way, i) => (
              <label key={way} className="flex items-center gap-2">
                <input type="radio" name="way" value={way} defaultChecked={i === 0} className="accent-brand-600" />
                {t(title[way])}
              </label>
            ))}
            {!order.deliveryAddress && (
              <Field label={t("orders.address")}>
                <input name="deliveryAddress" required maxLength={500} placeholder={t("cart.addressPlaceholder")} className={inputClass} />
              </Field>
            )}
            <SubmitButton size="sm" variant="secondary">
              {t("way.changeSave")}
            </SubmitButton>
          </ActionForm>
        </details>
      )}
      {ACTIVE.includes(order.status) && (
        <LiveRefresh
          stamp={orderStamp(order, tracking)}
          check={checkOrder.bind(null, order.id)}
          locale={locale}
          // While a truck is coming with its position known, its map follows it.
          intervalMs={tracking?.turn === "next" ? 15_000 : undefined}
          labels={{ refresh: t("requests.refresh"), updated: t("requests.refreshedAt"), failed: t("requests.refreshFailed"), outdated: t("requests.refreshOutdated") }}
        />
      )}
    </Card>
  );
}

/** What the order can still be changed to: anything offered until it is accepted, then only between pickup and a delivery the buyer pays for. */
async function otherWays(order: Order) {
  const open = order.status === "placed" || (order.status === "confirmed" && order.way !== "supplier" && order.way !== "buyer_driver" && order.delivery?.state !== "accepted");
  if (!open) return [];
  const [offered] = (await getDeliveryWays([order.supplierId], order.city)) ?? [];
  return (offered?.ways ?? []).filter((way) => way !== order.way && (order.status === "placed" || way !== "supplier"));
}

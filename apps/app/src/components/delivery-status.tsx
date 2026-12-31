import { Badge, Card } from "@stroybazaar/ui";
import { deliveryApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { DriverRatingForm } from "./order-actions";

async function loadDelivery(orderId: string) {
  try {
    return (await unwrap((await deliveryApi()).GET("/buyer/orders/{orderId}/delivery", { params: { path: { orderId } } }))).delivery;
  } catch (error) {
    // The order page works without it.
    console.error(error);
    return null;
  }
}

const TONES = { open: "neutral", assigned: "info", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;

/** The StroyBazaar driver bringing the order: who, in which vehicle, and how far they are; then a rating. */
export async function DeliveryStatus({ orderId }: { orderId: string }) {
  const [{ t, text, tajikTime }, delivery] = await Promise.all([getI18n(), loadDelivery(orderId)]);
  if (!delivery) return null;
  const { driver } = delivery;
  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("delivery.driver")}</h2>
        <Badge tone={TONES[delivery.status]}>{t(`delivery.status.${delivery.status}`)}</Badge>
      </div>
      {driver && (
        <div>
          <p className="font-medium">{driver.name}</p>
          <a href={`tel:${driver.phone}`} className="text-brand-700 underline">
            {driver.phone}
          </a>
          <p className="text-stone-600">
            {text(driver.vehicle)} · {driver.plate}
          </p>
        </div>
      )}
      {delivery.status === "assigned" && delivery.arriveAt && (
        <p>
          {t("delivery.arriveAt")}: {tajikTime(delivery.arriveAt)}
        </p>
      )}
      {delivery.yourRating && <p>{t("delivery.yourRating", { stars: delivery.yourRating.stars })}</p>}
      {delivery.canRate && <DriverRatingForm orderId={orderId} />}
    </Card>
  );
}

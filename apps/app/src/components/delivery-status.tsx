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

export const DELIVERY_TONES = { open: "neutral", assigned: "info", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;

/** Who is coming: name, phone to call, vehicle and plate. */
export const DriverDetails = ({ name, phone, vehicle, plate }: { name: string; phone: string; vehicle: string; plate: string }) => (
  <div>
    <p className="font-medium">{name}</p>
    <a href={`tel:${phone}`} className="text-brand-700 underline">
      {phone}
    </a>
    <p className="text-stone-600">
      {vehicle} · {plate}
    </p>
  </div>
);

/** The StroyBazaar driver bringing the order: who, in which vehicle, and how far they are; then a rating. */
export async function DeliveryStatus({ orderId }: { orderId: string }) {
  const [{ t, text, tajikTime }, delivery] = await Promise.all([getI18n(), loadDelivery(orderId)]);
  if (!delivery) return null;
  const { driver } = delivery;
  return (
    <Card className="space-y-3 p-5 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{t("delivery.driver")}</h2>
        <Badge tone={DELIVERY_TONES[delivery.status]}>{t(`delivery.status.${delivery.status}`)}</Badge>
      </div>
      {driver && <DriverDetails {...driver} vehicle={text(driver.vehicle)} />}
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

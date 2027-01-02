import { Badge, SubmitButton } from "@stroybazaar/ui";
import { dropDriver } from "@/lib/actions";
import { deliveryApi, unwrap } from "@/lib/api";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

async function loadDelivery(orderId: string) {
  try {
    return (await unwrap((await deliveryApi()).GET("/buyer/orders/{orderId}/delivery", { params: { path: { orderId } } }))).delivery;
  } catch (error) {
    // The order page works without it.
    console.error(error);
    return null;
  }
}

const DELIVERY_TONES = { open: "neutral", assigned: "info", picked_up: "warning", delivered: "success", cancelled: "neutral", expired: "neutral" } as const;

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

/** A driver from the load board of before who brings the order: who, how far they are, and doing without them. */
export async function DeliveryStatus({ orderId }: { orderId: string }) {
  const [{ t, text, money, tajikTime }, delivery] = await Promise.all([getI18n(), loadDelivery(orderId)]);
  if (!delivery) return null;
  const { driver } = delivery;
  return (
    <div className="space-y-3">
      <Badge tone={DELIVERY_TONES[delivery.status]}>{t(`delivery.status.${delivery.status}`)}</Badge>
      {driver && <DriverDetails {...driver} vehicle={text(driver.vehicle)} />}
      {delivery.status === "assigned" && delivery.arriveAt && (
        <p>
          {t("delivery.arriveAt")}: {tajikTime(delivery.arriveAt)}
        </p>
      )}
      {delivery.youPay !== null && delivery.status !== "delivered" && (
        <p>
          {t("way.youPay")} <span className="font-medium">{money(delivery.youPay)}</span>
        </p>
      )}
      {delivery.canDrop && (
        <ActionForm action={dropDriver} className="space-y-1">
          <input type="hidden" name="orderId" value={orderId} />
          <input type="hidden" name="loadId" value={delivery.id} />
          <SubmitButton size="sm" variant="secondary">
            {t("delivery.drop")}
          </SubmitButton>
          <p className="text-xs text-stone-500">{t("delivery.dropHint")}</p>
        </ActionForm>
      )}
    </div>
  );
}

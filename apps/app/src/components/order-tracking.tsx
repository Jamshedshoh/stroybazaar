import type { Api, TrackerApi } from "@stroybazaar/api-client";
import { arrivalText, CITY_PLACES, tajikClock } from "@stroybazaar/shared";
import { Card } from "@stroybazaar/ui";
import { Truck } from "lucide-react";
import { MAP_STYLE_URL } from "@/lib/config";
import { getI18n } from "@/lib/i18n";
import { OrderMap } from "./order-map";

/** How the delivery is going: about when it arrives, whose turn it is, and where the truck is when the driver shares it. */
export async function OrderTracking({ order, tracking }: { order: Api["Order"]; tracking: TrackerApi["Tracking"] }) {
  const { t, locale } = await getI18n();
  const { arrival, step, pickedUpAt, turn, position, place } = tracking;
  const phone = order.ownDriver?.phone;
  return (
    <Card className="space-y-4 p-5">
      <div className="flex items-start gap-4">
        <Truck className="mt-1 h-6 w-6 shrink-0 text-brand-600" aria-hidden />
        <div className="min-w-0 space-y-1">
          <h2 className="text-sm text-stone-500">{t("track.title")}</h2>
          <p className="text-xl font-semibold">{arrival ? arrivalText(arrival, locale) : t(`track.step.${step}`)}</p>
          {!arrival && step === "on_the_way" && <p>{t("track.noTime")}</p>}
          {turn && <p className={turn === "next" ? "font-medium text-emerald-700" : undefined}>{t(`track.turn.${turn}`)}</p>}
          {pickedUpAt && step === "on_the_way" && <p className="text-sm text-stone-600">{t("track.pickedUpAt", { time: tajikClock(pickedUpAt, locale) })}</p>}
          {arrival?.late && phone && (
            <p className="text-sm">
              {t("track.callDriver")}{" "}
              <a href={`tel:${phone}`} className="font-medium text-brand-700 underline">
                {phone}
              </a>
            </p>
          )}
        </div>
      </div>
      <OrderMap orderId={order.id} styleUrl={MAP_STYLE_URL} city={CITY_PLACES[order.city]} truck={position} place={place} />
    </Card>
  );
}

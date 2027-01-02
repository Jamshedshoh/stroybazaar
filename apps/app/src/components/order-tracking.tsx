import type { TrackerApi } from "@stroybazaar/api-client";
import { arrivalText, tajikClock } from "@stroybazaar/shared";
import { Card } from "@stroybazaar/ui";
import { Truck } from "lucide-react";
import { getI18n } from "@/lib/i18n";

/** How the delivery is going: about when it arrives, and whose turn it is. */
export async function OrderTracking({ tracking: { arrival, step, pickedUpAt, turn }, phone }: { tracking: TrackerApi["Tracking"]; phone: string | null }) {
  const { t, locale } = await getI18n();
  return (
    <Card className="flex items-start gap-4 p-5">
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
    </Card>
  );
}

import type { TrackerApi } from "@stroybazaar/api-client";
import { arrivalText, mapLink, tajikClock } from "@stroybazaar/shared";
import { Alert, ArrivalChoice, SubmitButton } from "@stroybazaar/ui";
import { saveArrival, saveTracking } from "@/lib/actions";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

type Tracking = TrackerApi["Tracking"];

/** Whether the buyer can follow this delivery, and what they see of it. */
export async function TrackingCard({ orderId, supplierId, tracking }: { orderId: string; supplierId: string; tracking: Tracking }) {
  const { t, locale } = await getI18n();
  const { on, arrival, turn, pickedUpAt, step, position } = tracking;
  const ids = (
    <>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="supplierId" value={supplierId} />
    </>
  );
  return (
    <div className="space-y-3 border-t border-stone-200 pt-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-medium">{t(on ? "track.on" : "track.switch")}</p>
          <p className="text-stone-600">{t("track.switchHint")}</p>
        </div>
        <ActionForm key={String(on)} action={saveTracking} successMessage={false}>
          {ids}
          <input type="hidden" name="on" value={on ? "no" : "yes"} />
          <SubmitButton size="sm" variant="secondary">
            {t(on ? "track.turnOff" : "track.turnOn")}
          </SubmitButton>
        </ActionForm>
      </div>
      {on && (
        <>
          {arrival?.late ? <Alert tone="warning">{arrivalText(arrival, locale)}</Alert> : <p className="font-medium">{arrival ? arrivalText(arrival, locale) : t("track.noTime")}</p>}
          {step === "on_the_way" && (
            <p className="text-stone-600">
              {[pickedUpAt && t("track.pickedUpAt", { time: tajikClock(pickedUpAt, locale) }), turn && t(`track.supplierTurn.${turn}`)].filter(Boolean).join(". ")}
            </p>
          )}
          {position && (
            <p>
              {t("track.seenAt", { time: tajikClock(position.at, locale) })}{" "}
              <a href={mapLink(position)} target="_blank" rel="noreferrer" className="font-medium text-brand-700 underline">
                {t("track.openMap")}
              </a>
            </p>
          )}
          {/* Worked out from the road: a time given now wouldn't be shown. */}
          {arrival?.by !== "road" && (
            <details>
              <summary className="cursor-pointer font-medium">{t(arrival ? "track.timeChange" : "track.time")}</summary>
              <ActionForm key={arrival?.at} action={saveArrival} className="mt-3 space-y-3" successMessage={false} keepInput>
                {ids}
                <ArrivalChoice locale={locale} />
                <SubmitButton size="sm" variant="secondary">
                  {t("track.timeSave")}
                </SubmitButton>
              </ActionForm>
              {arrival && (
                <ActionForm action={saveArrival} className="mt-2" successMessage={false}>
                  {ids}
                  <input type="hidden" name="in" value="none" />
                  <SubmitButton size="sm" variant="ghost">
                    {t("track.timeClear")}
                  </SubmitButton>
                </ActionForm>
              )}
            </details>
          )}
        </>
      )}
    </div>
  );
}

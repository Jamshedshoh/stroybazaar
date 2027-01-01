import type { DeliveryApi } from "@stroybazaar/api-client";
import { cityName, notCoveredReady } from "@stroybazaar/shared";
import { Alert, Field, inputClass, SubmitButton } from "@stroybazaar/ui";
import { saveDeliverySettings } from "@/lib/actions";
import { getI18n } from "@/lib/i18n";
import { ActionForm } from "./action-form";

type Settings = DeliveryApi["DeliverySettings"];

/**
 * Whether the supplier covers delivery: the first thing buyers see at checkout. On the dashboard and the Delivery page.
 * "Not covered" needs another way for buyers, so it is asked for and saved here too: always with `allWays`,
 * otherwise only while "Not covered" is chosen and something is missing.
 */
export async function CoveredChoice({ settings, supplierId, allWays = false }: { settings: Settings; supplierId: string; allWays?: boolean }) {
  const { t, locale } = await getI18n();
  const setup = !allWays && !notCoveredReady(settings);
  return (
    <div className="space-y-3">
      {settings.citiesWithoutWay.length > 0 && (
        <Alert tone="warning">{t("covered.noWay", { cities: settings.citiesWithoutWay.map((city) => cityName(city, locale)).join(", ") })}</Alert>
      )}
      <ActionForm key={supplierId} action={saveDeliverySettings} className="group space-y-3" keepInput>
        <input type="hidden" name="supplierId" value={supplierId} />
        {(["yes", "no"] as const).map((value) => (
          <label key={value} className="flex items-start gap-3 text-sm">
            <input type="radio" name="covered" value={value} defaultChecked={settings.covered === (value === "yes")} className="mt-1 accent-brand-600" />
            <span>
              <span className="block font-medium">{t(`covered.${value}`)}</span>
              <span className="block text-stone-600">{t(`covered.${value}Hint`)}</span>
            </span>
          </label>
        ))}
        {(allWays || setup) && (
          <div className={`space-y-4 border-t border-stone-200 pt-3 ${setup ? "hidden group-has-[input[value=no]:checked]:block" : ""}`}>
            <input type="hidden" name="ways" value={setup ? "ifNotCovered" : "always"} />
            <OtherWays settings={settings} setup={setup} />
          </div>
        )}
        <p className="text-xs text-stone-500">{t("covered.newOrders")}</p>
        <SubmitButton size="sm">{t("settings.save")}</SubmitButton>
      </ActionForm>
    </div>
  );
}

/** What else buyers can choose, and where they pick up. While setting up, pickup starts ticked if nothing is. */
async function OtherWays({ settings, setup }: { settings: Settings; setup: boolean }) {
  const { t, locale } = await getI18n();
  // Cities the supplier has left keep their address, and can be cleared.
  const cities = [...new Set([...settings.cities, ...settings.pickups.map((place) => place.city)])];
  return (
    <>
      <h3 className="font-semibold">{t("ways.title")}</h3>
      {(["pickup", "buyerDriver"] as const).map((way) => (
        <div key={way}>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={way} defaultChecked={way === "pickup" && setup ? settings.pickup || !settings.buyerDriver : settings[way]} className="h-4 w-4 accent-brand-600" />
            {t(`ways.${way}`)}
          </label>
          {way === "buyerDriver" && !settings.driversOn && <p className="mt-1 ml-6 text-xs text-stone-500">{t("ways.driversOff")}</p>}
        </div>
      ))}
      <div>
        <h4 className="text-sm font-semibold">{t("ways.places")}</h4>
        <p className="text-sm text-stone-600">{t("ways.placesHint")}</p>
      </div>
      {cities.map((city) => {
        const place = settings.pickups.find((row) => row.city === city);
        return (
          <fieldset key={city} className="grid gap-3 border-t border-stone-200 pt-3 sm:grid-cols-3">
            <legend className="float-left text-sm font-medium sm:col-span-3">{cityName(city, locale)}</legend>
            <input type="hidden" name="city" value={city} />
            <Field label={t("ways.address")}>
              <input name={`address.${city}`} defaultValue={place?.address} maxLength={300} className={inputClass} />
            </Field>
            <Field label={t("ways.area")}>
              <input name={`area.${city}`} defaultValue={place?.area} maxLength={100} className={inputClass} />
            </Field>
            <Field label={t("ways.note")}>
              <input name={`note.${city}`} defaultValue={place?.note ?? ""} maxLength={500} className={inputClass} />
            </Field>
          </fieldset>
        );
      })}
    </>
  );
}

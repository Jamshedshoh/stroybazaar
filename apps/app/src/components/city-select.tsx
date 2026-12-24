"use client";

import { CITIES, cityName, type City } from "@stroybazaar/shared";
import { MapPin } from "lucide-react";
import { setCity } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** The buyer's city, next to the language switcher. Changing it reloads the page for that city. */
export function CitySelect({ city }: { city: City }) {
  const { t, locale } = useI18n();
  return (
    <form action={setCity} className="relative flex min-w-0 flex-1 items-center sm:flex-none">
      <MapPin className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-stone-500" aria-hidden />
      <select
        name="city"
        defaultValue={city}
        key={city}
        aria-label={t("city.label")}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="w-full min-w-0 rounded-lg border border-stone-200 bg-white py-1 pl-6 pr-2 text-xs font-medium text-stone-700 hover:bg-stone-50 max-sm:h-11 max-sm:text-sm sm:w-auto"
      >
        {CITIES.map((code) => (
          <option key={code} value={code}>
            {cityName(code, locale)}
          </option>
        ))}
      </select>
    </form>
  );
}

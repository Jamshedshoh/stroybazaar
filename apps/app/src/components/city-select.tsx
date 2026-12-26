"use client";

import { CITIES, cityName, type City } from "@stroybazaar/shared";
import { ChevronDown, MapPin } from "lucide-react";
import { setCity } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** The buyer's city, next to the language switcher. Changing it reloads the page for that city. */
export function CitySelect({ city }: { city: City }) {
  const { t, locale } = useI18n();
  return (
    <form action={setCity} className="relative flex min-w-0 items-center">
      <MapPin className="pointer-events-none absolute left-0 size-4 text-brand-700" aria-hidden />
      <select
        name="city"
        defaultValue={city}
        key={city}
        aria-label={t("city.label")}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="h-10 w-full min-w-0 appearance-none bg-transparent pr-4 pl-5 text-[13px] font-semibold text-stone-800 hover:text-brand-700"
      >
        {CITIES.map((code) => (
          <option key={code} value={code}>
            {cityName(code, locale)}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-0 size-3" aria-hidden />
    </form>
  );
}

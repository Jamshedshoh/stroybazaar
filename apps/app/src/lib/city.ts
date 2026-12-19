import "server-only";
import { cityName, DEFAULT_CITY, isCity, type City } from "@stroybazaar/shared";
import { cookies } from "next/headers";
import { cache } from "react";
import { getLocale } from "./i18n";

export const CITY_COOKIE = "sb_city";

/** The buyer's chosen city; Dushanbe until they choose, or when the cookie holds an unknown city. */
export const getCity = cache(async (): Promise<City> => {
  const saved = (await cookies()).get(CITY_COOKIE)?.value;
  return isCity(saved) ? saved : DEFAULT_CITY;
});

/** The chosen city and its name in the current language. */
export const getCityLabel = cache(async () => {
  const [city, locale] = await Promise.all([getCity(), getLocale()]);
  return { city, label: cityName(city, locale) };
});

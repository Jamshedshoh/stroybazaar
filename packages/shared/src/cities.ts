import type { LocalizedText } from "./i18n";
import type { Locale } from "./locales";

// Matches the database's and the APIs' `City` enum.
export const CITIES = [
  "dushanbe",
  "khujand",
  "kulob",
  "bokhtar",
  "khorog",
  "isfara",
  "istaravshan",
  "panjakent",
  "tursunzade",
] as const;
export type City = (typeof CITIES)[number];

/** The buyer's city until they choose one. */
export const DEFAULT_CITY: City = "dushanbe";

export const CITY_NAMES: Record<City, LocalizedText> = {
  dushanbe: { en: "Dushanbe", ru: "Душанбе", tj: "Душанбе" },
  khujand: { en: "Khujand", ru: "Худжанд", tj: "Хуҷанд" },
  kulob: { en: "Kulob", ru: "Куляб", tj: "Кӯлоб" },
  bokhtar: { en: "Bokhtar", ru: "Бохтар", tj: "Бохтар" },
  khorog: { en: "Khorog", ru: "Хорог", tj: "Хоруғ" },
  isfara: { en: "Isfara", ru: "Исфара", tj: "Исфара" },
  istaravshan: { en: "Istaravshan", ru: "Истаравшан", tj: "Истаравшан" },
  panjakent: { en: "Panjakent", ru: "Пенджикент", tj: "Панҷакент" },
  tursunzade: { en: "Tursunzade", ru: "Турсунзаде", tj: "Турсунзода" },
};

export const isCity = (value: unknown): value is City => CITIES.includes(value as City);

export const cityName = (city: City, locale: Locale) => CITY_NAMES[city][locale];

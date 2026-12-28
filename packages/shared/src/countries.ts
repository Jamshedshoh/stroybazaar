// The countries whose phone numbers StroyBazaar can take, one table for every service and screen. Admins choose
// which of them can sign in (admin Settings); Tajikistan is always one. Adding a country is one row here, plus its
// regex in the sign-in countries migration's fill if existing accounts may use it.
import type { Locale } from "./locales";

export const COUNTRY_IDS = ["tj", "uz", "kg", "kz", "ru", "tm", "af", "cn", "tr", "ae", "ca"] as const;
export type CountryId = (typeof COUNTRY_IDS)[number];

/** Always allowed: OsonSMS and every account from before the list are here. */
export const HOME_COUNTRY: CountryId = "tj";

export interface Country {
  id: CountryId;
  /** The calling code, e.g. "+992". */
  code: string;
  /** Digits after the code. */
  length: number;
  /** For a code several countries share (+7, +1): the starts of the national number that are this country's. */
  starts?: readonly string[];
  /**
   * The digit people put before a national number inside the country ("8 701 …" in Kazakhstan, "0532 …" in Turkey),
   * which the phone field drops.
   */
  trunk?: string;
  /** A national number, spaced as people write it: the phone field's placeholder. */
  placeholder: string;
  names: Record<Locale, string>;
}

// Canada's geographic area codes: +1 numbers with any other area code (the US, the Caribbean) aren't Canadian.
const CANADA_AREA_CODES = (
  "204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 403 416 418 428 431 437 438 450 468 474 506 514 519 " +
  "548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942"
).split(" ");

export const COUNTRIES: readonly Country[] = [
  { id: "tj", code: "+992", length: 9, placeholder: "92 555 01 01", names: { en: "Tajikistan", ru: "Таджикистан", tj: "Тоҷикистон" } },
  { id: "uz", code: "+998", length: 9, placeholder: "90 123 45 67", names: { en: "Uzbekistan", ru: "Узбекистан", tj: "Ӯзбекистон" } },
  { id: "kg", code: "+996", length: 9, trunk: "0", placeholder: "700 123 456", names: { en: "Kyrgyzstan", ru: "Кыргызстан", tj: "Қирғизистон" } },
  { id: "kz", code: "+7", length: 10, starts: ["6", "7"], trunk: "8", placeholder: "701 234 56 78", names: { en: "Kazakhstan", ru: "Казахстан", tj: "Қазоқистон" } },
  { id: "ru", code: "+7", length: 10, starts: ["3", "4", "8", "9"], trunk: "8", placeholder: "912 345 67 89", names: { en: "Russia", ru: "Россия", tj: "Русия" } },
  { id: "tm", code: "+993", length: 8, placeholder: "65 12 34 56", names: { en: "Turkmenistan", ru: "Туркменистан", tj: "Туркманистон" } },
  { id: "af", code: "+93", length: 9, trunk: "0", placeholder: "70 123 4567", names: { en: "Afghanistan", ru: "Афганистан", tj: "Афғонистон" } },
  { id: "cn", code: "+86", length: 11, trunk: "0", placeholder: "138 0013 8000", names: { en: "China", ru: "Китай", tj: "Чин" } },
  { id: "tr", code: "+90", length: 10, trunk: "0", placeholder: "532 123 45 67", names: { en: "Turkey", ru: "Турция", tj: "Туркия" } },
  { id: "ae", code: "+971", length: 9, trunk: "0", placeholder: "50 123 4567", names: { en: "United Arab Emirates", ru: "ОАЭ", tj: "Аморатҳои Муттаҳидаи Араб" } },
  { id: "ca", code: "+1", length: 10, starts: CANADA_AREA_CODES, placeholder: "416 555 0101", names: { en: "Canada", ru: "Канада", tj: "Канада" } },
];

export function isCountryId(id: string): id is CountryId {
  return (COUNTRY_IDS as readonly string[]).includes(id);
}

export function countryById(id: CountryId): Country {
  return COUNTRIES.find((c) => c.id === id)!;
}

/** The country's whole example number, e.g. "+992925550101". */
export function examplePhone(country: Country): string {
  return `${country.code}${country.placeholder.replace(/\D/g, "")}`;
}

/**
 * The country whose code begins `phone` (an E.164 number, or the start of one), and for a shared code the digits
 * after it too. The number's length isn't checked.
 */
export function countryByPrefix(phone: string): Country | null {
  for (const country of COUNTRIES) {
    if (!phone.startsWith(country.code)) continue;
    const national = phone.slice(country.code.length);
    if (!country.starts || country.starts.some((start) => national.startsWith(start))) return country;
  }
  return null;
}

export type PhoneRefusal =
  | { reason: "unknown" }
  | { reason: "notAllowed"; country: CountryId }
  | { reason: "incomplete"; country: CountryId };

/** Why `phone` (E.164) can't be used while the countries `allowed` are on; null when it can. Tajikistan is always on. */
export function phoneRefusal(phone: string, allowed: readonly string[]): PhoneRefusal | null {
  const country = countryByPrefix(phone);
  if (!country) return { reason: "unknown" };
  if (country.id !== HOME_COUNTRY && !allowed.includes(country.id)) return { reason: "notAllowed", country: country.id };
  const national = phone.slice(country.code.length);
  if (!/^\d+$/.test(national) || national.length !== country.length) return { reason: "incomplete", country: country.id };
  return null;
}

export function isPhoneAllowed(phone: string, allowed: readonly string[]): boolean {
  return phoneRefusal(phone, allowed) === null;
}

/** A country as a phone field offers it, named in the page's language. */
export interface PhoneCountry {
  id: CountryId;
  code: string;
  name: string;
  placeholder: string;
}

/** The allowed countries for a phone field: Tajikistan first, then by name in `locale`. Unknown ids are left out. */
export function phoneCountries(ids: readonly string[], locale: Locale): PhoneCountry[] {
  const chosen = COUNTRIES.filter((c) => c.id === HOME_COUNTRY || ids.includes(c.id));
  const named = chosen.map((c) => ({ id: c.id, code: c.code, name: c.names[locale], placeholder: c.placeholder }));
  const [home, ...rest] = named;
  return [home!, ...rest.sort((a, b) => a.name.localeCompare(b.name, locale))];
}

// The "Countries that can sign in" list on admin Settings: which boxes are ticked, which can change, and why not.
import { COUNTRY_IDS, HOME_COUNTRY, phoneCountries, type CountryId } from "./countries";
import type { Locale } from "./locales";

/**
 * Why a row can't change or needs a word: always on (Tajikistan), your own number's country, no SMS provider
 * reaches it (off: can't be ticked; on: warns), or reach unknown because message-api didn't answer.
 */
export type CountryRowNote = "always" | "own" | "unreached" | "unreachedOn" | "reachUnknown" | null;

export interface CountryRow {
  id: CountryId;
  code: string;
  name: string;
  checked: boolean;
  disabled: boolean;
  note: CountryRowNote;
}

/**
 * Every country, Tajikistan first then by name. `allowed`: the saved list; `reach`: the countries an SMS reaches
 * now (null: unknown); `own`: the admin's own number's country, which can't be turned off.
 */
export function countrySettingRows({ allowed, reach, own, locale }: {
  allowed: readonly string[];
  reach: readonly string[] | null;
  own: CountryId | null;
  locale: Locale;
}): CountryRow[] {
  return phoneCountries(COUNTRY_IDS, locale).map(({ id, code, name }) => {
    const on = allowed.includes(id);
    const row = (checked: boolean, disabled: boolean, note: CountryRowNote): CountryRow => ({ id, code, name, checked, disabled, note });
    if (id === HOME_COUNTRY) return row(true, true, "always");
    if (id === own) return row(true, true, "own");
    // Countries already on can always be turned off; one can be turned on only when an SMS is known to reach it.
    if (reach === null) return row(on, !on, "reachUnknown");
    if (!reach.includes(id)) return on ? row(true, false, "unreachedOn") : row(false, true, "unreached");
    return row(on, false, null);
  });
}

/** The `allowed` countries whose numbers no SMS provider reaches now (`reach`), in table order: Messages warns. */
export function unreachedCountries(allowed: readonly string[], reach: readonly string[]): CountryId[] {
  return COUNTRY_IDS.filter((id) => allowed.includes(id) && !reach.includes(id));
}

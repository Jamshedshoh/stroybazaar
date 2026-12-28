// Sign-in phone fields show the country's code in gray (+992 for Tajikistan; a picker once admins allow more
// countries), and the person types the rest of the number.
import { countryById, countryByPrefix, HOME_COUNTRY, isCountryId, type Country, type CountryId } from "./countries";

const countryOf = (country: string | undefined): Country => countryById(country && isCountryId(country) ? country : HOME_COUNTRY);

/** "+992" as typed: the plus, then the digits, with spaces or dashes allowed between them and after. */
const codeTyped = (code: string) => new RegExp(`^\\s*\\+\\s*${code.slice(1).split("").join("[\\s-]*")}[\\s-]*`);

/**
 * What a phone field shows after the gray code: `phone` without `country`'s own code (Tajikistan's when not given).
 * For a number going back into the field, and for one pasted or autofilled in full. Anything else is left as typed.
 */
export function phoneRest(phone: string, country?: string): string {
  return phone.replace(codeTyped(countryOf(country).code), "");
}

/**
 * The phone number for what was typed after the gray code of `country` (Tajikistan's when not given): the code
 * and the digits, whatever their count (the server says if the number is wrong). A number typed with its own "+"
 * (another country's, or a full number) is taken as it is, and so is a full number of `country` without its "+".
 */
export function phoneFromField(rest: string, country?: string): string {
  const { code, length, trunk } = countryOf(country);
  const typed = rest.trim();
  const digits = typed.replace(/\D/g, "");
  if (typed.startsWith("+")) return `+${digits}`;
  if (digits.length === code.length - 1 + length && digits.startsWith(code.slice(1))) return `+${digits}`;
  // Written as at home, after the trunk digit ("8 701 …"): without it, or a Kazakh 8 would read as Russian.
  if (trunk && digits.length === length + 1 && digits.startsWith(trunk)) return `${code}${digits.slice(1)}`;
  return `${code}${digits}`;
}

/**
 * The phone box's autofill: the national part while Tajikistan is the only country (its code is shown), the whole
 * international number once there is a picker, so a filled-in number picks its own country.
 */
export function phoneAutoComplete(choices: number): "tel" | "tel-national" {
  return choices > 1 ? "tel" : "tel-national";
}

/**
 * A number pasted or autofilled in full ("+998 90 …") whose country is `allowed`: that country, and what to show
 * after its code. Null for anything else, which stays as typed.
 */
export function splitPhone(value: string, allowed: readonly string[]): { country: CountryId; rest: string } | null {
  if (!value.trim().startsWith("+")) return null;
  const country = countryByPrefix(`+${value.replace(/\D/g, "")}`);
  if (!country || !allowed.includes(country.id)) return null;
  return { country: country.id, rest: value.replace(codeTyped(country.code), "") };
}

/** Enough digits typed after the gray code for `country`'s numbers: the sign-in buttons wait for that. */
export function phoneLooksComplete(rest: string, country: string): boolean {
  return rest.replace(/\D/g, "").length >= countryOf(country).length;
}

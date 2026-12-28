import { prisma } from "@stroybazaar/db";
import { COUNTRY_IDS, countryById, HOME_COUNTRY, phoneRefusal, type CountryId } from "@stroybazaar/shared";
import { ApiError } from "./errors";

/** The sign-in switches admins set in admin-app (one row, id 1). */
export interface AuthSettingsValues {
  /** New buyers prove the phone with an SMS code; accounts that never did get one code at sign-in. */
  signUpCode: boolean;
  /** Every phone sign-in needs an SMS code after the password. */
  signInCode: boolean;
  /** The countries whose numbers can sign up, sign in and be added as staff: Tajikistan always, in table order. */
  countries: CountryId[];
  updatedAt: Date | null;
  updatedById: string | null;
}

const DEFAULTS = { signUpCode: true, signInCode: false } as const;

/** Known ids only, Tajikistan always, in the table's order. */
const normalize = (ids: readonly string[]): CountryId[] => COUNTRY_IDS.filter((id) => id === HOME_COUNTRY || ids.includes(id));

type Row = { signUpCode: boolean; signInCode: boolean; countries: string[]; updatedAt: Date; updatedById: string | null };
const values = (row: Row): AuthSettingsValues => ({
  signUpCode: row.signUpCode,
  signInCode: row.signInCode,
  countries: normalize(row.countries),
  updatedAt: row.updatedAt,
  updatedById: row.updatedById,
});

/** The current switches, read fresh on every call so a change applies at once. Never writes. */
export async function loadAuthSettings(): Promise<AuthSettingsValues> {
  const row = await prisma.authSettings.findUnique({ where: { id: 1 } });
  if (!row) return { ...DEFAULTS, countries: [HOME_COUNTRY], updatedAt: null, updatedById: null };
  return values(row);
}

/** Saves both switches, the countries when given (left out: kept), and the admin who changed them. */
export async function saveAuthSettings(
  settings: { signUpCode: boolean; signInCode: boolean; countries?: readonly CountryId[] },
  adminId: string,
): Promise<AuthSettingsValues> {
  const { countries, ...switches } = settings;
  const data = { ...switches, ...(countries && { countries: normalize(countries) }), updatedById: adminId };
  return values(await prisma.authSettings.upsert({ where: { id: 1 }, update: data, create: { id: 1, ...data } }));
}

/**
 * Refuses a phone number (E.164) that can't be used now: 403 `COUNTRY_NOT_ALLOWED` for a country that is off (or
 * none StroyBazaar serves, `country: null`), 422 `PHONE_INCOMPLETE` for an allowed country's number of the wrong length.
 */
export async function assertPhoneAllowed(phone: string): Promise<void> {
  const refusal = phoneRefusal(phone, (await loadAuthSettings()).countries);
  if (!refusal) return;
  if (refusal.reason === "unknown") {
    throw new ApiError(403, "COUNTRY_NOT_ALLOWED", "StroyBazaar doesn't serve phone numbers from this country.", { country: null });
  }
  const { names, length, code } = countryById(refusal.country);
  if (refusal.reason === "notAllowed") {
    throw new ApiError(403, "COUNTRY_NOT_ALLOWED", `Phone numbers from ${names.en} can't be used on StroyBazaar.`, { country: refusal.country });
  }
  throw new ApiError(422, "PHONE_INCOMPLETE", `Check the number: ${names.en} numbers have ${length} digits after ${code}.`, {
    country: refusal.country,
  });
}

// Which SMS provider sends: the one admins chose on the Messages page, when it is ready, else SMS_PROVIDER's.
// The choice is one SmsProviderChoice row; credentials stay in the environment (config.ts).
import { prisma } from "@stroybazaar/db";
import { COUNTRIES, examplePhone, type CountryId } from "@stroybazaar/shared";
import type { Providers, SmsProvider, SmsProviderName } from "./providers/types";

export type SmsChoice = { provider: string; changedAt: Date; changedById: string };

export function loadSmsChoice(): Promise<SmsChoice | null> {
  return prisma.smsProviderChoice.findUnique({ where: { id: 1 }, select: { provider: true, changedAt: true, changedById: true } });
}

export function saveSmsChoice(provider: SmsProviderName, adminId: string): Promise<SmsChoice> {
  const data = { provider, changedById: adminId };
  return prisma.smsProviderChoice.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
    select: { provider: true, changedAt: true, changedById: true },
  });
}

/**
 * The provider for the next SMS: `chosen` when it is a ready option, else SMS_PROVIDER's. A choice whose settings
 * were since removed from the environment falls back with a warning rather than failing every code.
 */
export function activeSms(providers: Providers, chosen: string | null | undefined): SmsProvider {
  if (!chosen) return providers.sms;
  const option = providers.smsOptions?.find((o) => o.name === chosen);
  if (option?.provider) return option.provider;
  if (chosen !== providers.sms.name) console.warn(`[sms] chosen provider ${chosen} isn't ready; using ${providers.sms.name}`);
  return providers.sms;
}

/** Every SMS provider that can be asked about its messages: SMS_PROVIDER's, then each ready option, once each. */
export function smsProvidersOf(providers: Providers): SmsProvider[] {
  const all = [providers.sms, ...(providers.smsOptions ?? []).flatMap((o) => (o.provider ? [o.provider] : []))];
  return all.filter((sms, i) => all.findIndex((other) => other.name === sms.name) === i);
}

// "For other countries" (Messages page): the provider for numbers the main one doesn't reach. OsonSMS reaches only
// Tajik numbers, so only the international ones can be chosen. One SmsOtherCountriesChoice row; none before the first.
export const OTHER_COUNTRIES_PROVIDERS = ["twilio", "telnyx"] as const;
export type OtherCountriesProvider = (typeof OTHER_COUNTRIES_PROVIDERS)[number];
export type OtherCountriesChoice = { provider: string | null; changedAt: Date; changedById: string };

export function loadOtherCountriesChoice(): Promise<OtherCountriesChoice | null> {
  return prisma.smsOtherCountriesChoice.findUnique({ where: { id: 1 }, select: { provider: true, changedAt: true, changedById: true } });
}

export function saveOtherCountriesChoice(provider: OtherCountriesProvider | null, adminId: string): Promise<OtherCountriesChoice> {
  const data = { provider, changedById: adminId };
  return prisma.smsOtherCountriesChoice.upsert({
    where: { id: 1 },
    update: data,
    create: { id: 1, ...data },
    select: { provider: true, changedAt: true, changedById: true },
  });
}

/** The other-countries provider in use: the chosen one while it is ready, else none. */
export function otherCountriesSms(providers: Providers, chosen: string | null | undefined): SmsProvider | null {
  if (!chosen) return null;
  return providers.smsOptions?.find((o) => o.name === chosen)?.provider ?? null;
}

/**
 * The provider for an SMS to `phone`: the main one (the admins' choice, else SMS_PROVIDER's) when it reaches the
 * number, else the other-countries one when it does; null when neither does.
 */
export function pickSms(providers: Providers, chosen: { main?: string | null; other?: string | null }, phone: string): SmsProvider | null {
  const main = activeSms(providers, chosen.main);
  if (main.serves(phone)) return main;
  const other = otherCountriesSms(providers, chosen.other);
  return other?.serves(phone) ? other : null;
}

/** The built-in countries an SMS reaches now (by each one's example number): admin Settings offers only these. */
export function smsReach(providers: Providers, chosen: { main?: string | null; other?: string | null }): CountryId[] {
  return COUNTRIES.filter((c) => pickSms(providers, chosen, examplePhone(c)) !== null).map((c) => c.id);
}

/** Both admin choices, read together for every SMS. */
export async function loadSmsChoices(): Promise<{ main: string | null; other: string | null }> {
  const [main, other] = await Promise.all([loadSmsChoice(), loadOtherCountriesChoice()]);
  return { main: main?.provider ?? null, other: other?.provider ?? null };
}

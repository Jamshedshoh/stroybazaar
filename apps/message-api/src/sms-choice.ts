// Which SMS provider sends: the one admins chose on the Messages page, when it is ready, else SMS_PROVIDER's.
// The choice is one SmsProviderChoice row; credentials stay in the environment (config.ts).
import { prisma } from "@stroybazaar/db";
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

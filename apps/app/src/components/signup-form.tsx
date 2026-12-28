"use client";

import type { PhoneCountry } from "@stroybazaar/shared";
import { SignUpForm as SharedSignUpForm } from "@stroybazaar/ui";
import { signIn } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Buyer sign-up: phone, one SMS code, then a password. */
export function SignUpForm({ next, devHint, countries }: { next: string; devHint: boolean; countries: readonly PhoneCountry[] }) {
  const { t } = useI18n();
  return (
    <SharedSignUpForm t={t} next={next} devHint={devHint} signIn={signIn} loginHref={`/login?next=${encodeURIComponent(next)}`} countries={countries} />
  );
}

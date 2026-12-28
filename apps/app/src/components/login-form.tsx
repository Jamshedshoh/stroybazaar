"use client";

import type { PhoneCountry } from "@stroybazaar/shared";
import { SignInForm } from "@stroybazaar/ui";
import { signIn } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Phone + password sign-in (the form is shared by the three websites). */
export function LoginForm({ next, devHint, countries }: { next: string; devHint: boolean; countries: readonly PhoneCountry[] }) {
  const { t } = useI18n();
  return <SignInForm t={t} next={next} devHint={devHint} signIn={signIn} signUpHref={`/signup?next=${encodeURIComponent(next)}`} countries={countries} />;
}

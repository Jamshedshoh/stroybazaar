"use client";

import { SignInForm } from "@stroybazaar/ui";
import { signIn } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Phone + password or email sign-in (the form is shared by the three websites). */
export function LoginForm({ next, devHint }: { next: string; devHint: boolean }) {
  const { t } = useI18n();
  return <SignInForm t={t} next={next} devHint={devHint} signIn={signIn} signUpHref={`/signup?next=${encodeURIComponent(next)}`} />;
}

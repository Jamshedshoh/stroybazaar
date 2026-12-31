"use client";

import type { PhoneCountry } from "@stroybazaar/shared";
import { SignInForm, SignUpForm as SharedSignUpForm } from "@stroybazaar/ui";
import { signIn } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Props = { next: string; devHint: boolean; countries: readonly PhoneCountry[] };

export function LoginForm({ next, ...props }: Props) {
  const { t } = useI18n();
  return <SignInForm t={t} next={next} signIn={signIn} signUpHref={`/signup?next=${encodeURIComponent(next)}`} {...props} />;
}

export function SignUpForm({ next, ...props }: Props) {
  const { t } = useI18n();
  return <SharedSignUpForm t={t} next={next} signIn={signIn} loginHref={`/login?next=${encodeURIComponent(next)}`} {...props} />;
}

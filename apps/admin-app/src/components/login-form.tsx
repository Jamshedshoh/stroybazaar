"use client";

import { SignInForm } from "@stroybazaar/ui";
import { requestEmailCode, requestOtp, verifyEmailCode, verifyOtp } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Phone or email sign-in (the form is shared by the three websites). */
export function LoginForm({ next, devHint }: { next: string; devHint: boolean }) {
  const { t } = useI18n();
  return (
    <SignInForm
      t={t}
      next={next}
      devHint={devHint}
      requestOtp={requestOtp}
      verifyOtp={verifyOtp}
      requestEmailCode={requestEmailCode}
      verifyEmailCode={verifyEmailCode}
    />
  );
}

"use client";

import { EmailSettings } from "@stroybazaar/ui";
import { confirmEmailLink, requestEmailLink } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

/** Adding or changing email sign-in for the signed-in account. */
export function EmailSignInSettings({ email, devHint }: { email: string | null; devHint: boolean }) {
  const { t } = useI18n();
  return <EmailSettings t={t} email={email} devHint={devHint} requestLink={requestEmailLink} confirmLink={confirmEmailLink} />;
}
